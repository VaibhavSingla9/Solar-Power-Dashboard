    terraform{
        required_providers{
            aws={
                source="hashicorp/aws"
                version="~>6.0"
            }
        }
    }

    provider "aws"{
        region=var.aws_region
    }

    #vpc
    resource "aws_vpc" "solar_vpc"{
        cidr_block="10.0.0.0/16"
        enable_dns_support=true
        enable_dns_hostnames=true

        tags={
            Name="solar-dashboard-vpc"
        }
    }

    #Public Subnet 
    resource "aws_subnet" "solar_public_subnet"{
        vpc_id=aws_vpc.solar_vpc.id
        cidr_block="10.0.1.0/24"
        map_public_ip_on_launch = true
        availability_zone="${var.aws_region}a"
        tags={
            Name="solar-dashboard-public-subnet"
        }
    }

    #internet gateway
    resource "aws_internet_gateway" "solar_igw"{
        vpc_id=aws_vpc.solar_vpc.id
        tags = {
        Name = "solar-dashboard-igw"
    }
    }

    #public route table
    resource "aws_route_table" "solar_route_table"{
        vpc_id=aws_vpc.solar_vpc.id
        route{
            cidr_block="0.0.0.0/0"
            gateway_id=aws_internet_gateway.solar_igw.id
        }

        tags = {
        Name = "solar-dashboard-public-rt"
        }
    }

    resource "aws_route_table_association" "solar_route_association"{
        subnet_id=aws_subnet.solar_public_subnet.id
        route_table_id=aws_route_table.solar_route_table.id
    }

    #security_group
    resource "aws_security_group" "solar_sg"{
        name="solar-dashboard-sg"
        description="Allow dashboard and SSH access"
        vpc_id=aws_vpc.solar_vpc.id

        #Dashboard access
        ingress{
            description="Solar Dashboard"
            from_port=3000
            to_port=3000
            protocol="tcp"
            cidr_blocks=["0.0.0.0/0"]
        }

        ingress{
            description="SSH access"
            from_port=22
            to_port=22
            protocol="tcp"
            cidr_blocks=["103.168.97.143/32"]
        }

        egress{
            from_port=0
            to_port=0
            protocol="-1"
            cidr_blocks=["0.0.0.0/0"]
        }

        tags={
            Name="solar-dashboard-sg"
        }
    }


# IAM Role for EC2
resource "aws_iam_role" "solar_ec2_role" {
  name = "solar-dashboard-ec2-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Service = "ec2.amazonaws.com"
      }
      Action = "sts:AssumeRole"
    }]
  })
}

# Allow EC2 to pull images from ECR
resource "aws_iam_role_policy_attachment" "ecr_readonly" {
  role       = aws_iam_role.solar_ec2_role.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly"
}

# Attach IAM Role to EC2
resource "aws_iam_instance_profile" "solar_instance_profile" {
  name = "solar-dashboard-instance-profile"
  role = aws_iam_role.solar_ec2_role.name
}

# Get latest Ubuntu 24.04 AMI
data "aws_ami" "ubuntu" {
  most_recent = true
  owners      = ["099720109477"]

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-arm64-server-*"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# EC2 Instance
resource "aws_instance" "solar_ec2" {
  ami                    = data.aws_ami.ubuntu.id
  instance_type          = "t4g.small"
  subnet_id              = aws_subnet.solar_public_subnet.id
  vpc_security_group_ids = [aws_security_group.solar_sg.id]
  iam_instance_profile   = aws_iam_instance_profile.solar_instance_profile.name
  key_name = "solar-dashboard-key"

  associate_public_ip_address = true

  root_block_device {
    volume_size = 15
    volume_type = "gp3"
  }

  tags = {
    Name = "solar-dashboard-ec2"
  }

  depends_on = [
  aws_iam_role_policy_attachment.ecr_readonly
  ]
}

# ECR Repository
resource "aws_ecr_repository" "solar_ecr" {
  name                 = "solar-dashboard"
  image_tag_mutability = "MUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  tags = {
    Name = "solar-dashboard-ecr"
  }
}
