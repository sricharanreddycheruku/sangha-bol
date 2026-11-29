FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/dist ./dist
COPY server.mjs api.mjs sync.mjs meeting-rules.mjs http-guard.mjs sync-delta.mjs static-path.mjs build-readiness.mjs ./
COPY public/byte-range.mjs ./public/byte-range.mjs
# synced books live here; docker-compose mounts a volume on it
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
