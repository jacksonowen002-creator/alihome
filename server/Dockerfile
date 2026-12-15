# Alihome API image. Built on the server by deploy/docker-compose.yml (or in CI later).
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY migrations ./migrations
# Photos: the compose file mounts a volume here; a new volume takes this folder's owner.
RUN mkdir -p /app/uploads && chown node:node /app/uploads
ENV UPLOAD_DIR=/app/uploads
# Runs as the unprivileged "node" user; the compose file also makes the filesystem read-only.
USER node
EXPOSE 4000
# Apply pending migrations, then start. Migrations are additive, so this is safe on every deploy.
CMD ["sh", "-c", "node dist/db/migrate.js && exec node dist/index.js"]
