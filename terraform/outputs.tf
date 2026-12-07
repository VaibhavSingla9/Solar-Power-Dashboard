
# EC2 Public IP
output "ec2_public_ip" {
  description = "Public IP of Solar Dashboard EC2"
  value       = aws_instance.solar_ec2.public_ip
}

# ECR Repository URL
output "ecr_repository_url" {
  description = "URL of Solar Dashboard ECR repository"
  value       = aws_ecr_repository.solar_ecr.repository_url
}

# ECR Repository Name
output "ecr_repository_name" {
  description = "Name of Solar Dashboard ECR repository"
  value       = aws_ecr_repository.solar_ecr.name
}
