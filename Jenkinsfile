pipeline{
    agent any

    stages{
        stage("Build docker image"){
            steps{
                sh "docker build -t solar-dashboard:${BUILD_NUMBER} ."
            }
        }
    }
}