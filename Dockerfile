# Imagen para cualquier servidor (AWS, Hostinger VPS, DigitalOcean, local…): sirve la web y la API desde un solo proceso en el puerto 4000.
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=4000
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY server ./server
COPY shared ./shared
EXPOSE 4000
CMD ["node", "server/src/index.js"]
