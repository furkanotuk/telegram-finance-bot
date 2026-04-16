FROM node:20-alpine

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY README.md ./README.md

ENV NODE_ENV=production

CMD ["npm", "start"]
