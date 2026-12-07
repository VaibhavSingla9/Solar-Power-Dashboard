#Use Node.js 22
FROM node:22-alpine

#Set application directory
WORKDIR /app

#Copy packages files
COPY package*.json ./

#Install production dependencies
RUN npm install --omit=dev

#Copy application files inclusig workbook
COPY . .

#Application confriguration
ENV NODE_ENV=production
ENV PORT=3000

#Expose application port
EXPOSE 3000

#Start application
CMD ["npm", "start"]
