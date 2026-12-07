
pipeline {
    agent any

    environment {
        PATH = "/usr/local/bin:/opt/homebrew/bin:${env.PATH}"
        AWS_REGION = "ap-south-1"
        ECR_REGISTRY = "749612458522.dkr.ecr.ap-south-1.amazonaws.com"
        ECR_REPOSITORY = "solar-dashboard"
    }

    stages {
        stage('Build Docker Image') {
            steps {
                sh 'docker build -t solar-dashboard:${BUILD_NUMBER} .'
            }
        }

        stage('Login to AWS ECR') {
            steps {
                withCredentials([usernamePassword(
                    credentialsId: 'aws-ecr-credentials',
                    usernameVariable: 'AWS_ACCESS_KEY_ID',
                    passwordVariable: 'AWS_SECRET_ACCESS_KEY'
                )]) {
                    sh '''
                        export AWS_DEFAULT_REGION=$AWS_REGION

                        aws ecr get-login-password --region $AWS_REGION |
                        docker login --username AWS --password-stdin $ECR_REGISTRY
                    '''
                }
            }
        }

        stage('Push Image to ECR') {
            steps {
                sh '''
                    docker tag solar-dashboard:${BUILD_NUMBER} \
                    $ECR_REGISTRY/$ECR_REPOSITORY:${BUILD_NUMBER}

                    docker push $ECR_REGISTRY/$ECR_REPOSITORY:${BUILD_NUMBER}
                '''
            }
        }


stage('Deploy to EC2') {
    steps {
        withCredentials([
            sshUserPrivateKey(
                credentialsId: 'ec2-ssh-key2',
                keyFileVariable: 'SSH_KEY',
                usernameVariable: 'SSH_USER'
            )
        ]) {
            sh """
                ssh -i "\$SSH_KEY" \
                    -o StrictHostKeyChecking=no \
                    \$SSH_USER@43.205.217.50 '
                    
                    set -e

                    aws ecr get-login-password --region ap-south-1 |
                    sudo docker login --username AWS --password-stdin 749612458522.dkr.ecr.ap-south-1.amazonaws.com

                    sudo docker pull 749612458522.dkr.ecr.ap-south-1.amazonaws.com/solar-dashboard:${BUILD_NUMBER}

                    sudo docker stop solar-dashboard || true
                    sudo docker rm solar-dashboard || true

                    sudo docker run -d --restart unless-stopped \
                    --name solar-dashboard \
                    -p 3000:3000 \
                    749612458522.dkr.ecr.ap-south-1.amazonaws.com/solar-dashboard:${BUILD_NUMBER}

                    sudo docker ps
                '
            """
        }
    }
}
    }
}
