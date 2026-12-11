FROM node:20-alpine
ARG CC_SERVER_PORT=9999
ENV CC_SERVER_PORT=${CC_SERVER_PORT}
WORKDIR /usr/src/app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
EXPOSE ${CC_SERVER_PORT}
CMD ["npm", "run", "start:server"]
