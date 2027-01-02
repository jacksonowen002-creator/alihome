# Alihome website image (Next.js). Built on the server by deploy/docker-compose.yml from the repository root.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Baked into the pages at build time: real data from the API, reached inside the Docker network.
# /v1 and /realtime are also sent to the API by Caddy before they get here; this covers the pages' own requests.
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_MODE=live API_ORIGIN=http://api:4000
ARG NEXT_PUBLIC_SITE_URL=https://alihome.ng
ARG NEXT_PUBLIC_PAYMENT_PROVIDER=flutterwave
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL NEXT_PUBLIC_PAYMENT_PROVIDER=$NEXT_PUBLIC_PAYMENT_PROVIDER
# Ad pixels of the live site. The ids are public (every visitor's browser gets them); empty switches a pixel off.
ARG NEXT_PUBLIC_META_PIXEL_ID=4430205093779779
ARG NEXT_PUBLIC_TIKTOK_PIXEL_ID=DCS3T5RC77U2RUIB126G
ENV NEXT_PUBLIC_META_PIXEL_ID=$NEXT_PUBLIC_META_PIXEL_ID NEXT_PUBLIC_TIKTOK_PIXEL_ID=$NEXT_PUBLIC_TIKTOK_PIXEL_ID
RUN npm run build

FROM node:22-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_MODE=live API_ORIGIN=http://api:4000
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/package.json /app/next.config.ts ./
COPY --from=build --chown=node:node /app/src/lib/api-origin.ts ./src/lib/api-origin.ts
# Runs as the unprivileged "node" user.
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3000", "-H", "0.0.0.0"]
