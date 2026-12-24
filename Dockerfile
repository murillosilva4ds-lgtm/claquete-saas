FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js vexapay.js ./
COPY api ./api
COPY lib ./lib
COPY public ./public
EXPOSE 3000
CMD ["npm","start"]
