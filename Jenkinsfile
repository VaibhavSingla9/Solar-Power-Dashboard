pipeline{
    agent any

    environment {
        PATH = "/usr/local/bin:/opt/homebrew/bin:${env.PATH}"
    }
    
    stages{
        stage("Build docker image"){
            steps{
                sh "docker build -t solar-dashboard:${BUILD_NUMBER} ."
            }
        }
    }
}