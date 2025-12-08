# Node API Dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install --production

COPY . .

ENV PORT=3010
EXPOSE 3010

CMD ["npm", "start"]
