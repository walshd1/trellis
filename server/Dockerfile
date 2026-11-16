# Trellis Sync Server + the Trellis web app (PWA build) in one small, dependency-free Node image.
# Build from the REPOSITORY ROOT (the web app lives in ../app):
#   docker build -f server/Dockerfile -t trellis-sync .
# docker compose (server/docker-compose.yml) already uses the repository root as its build context.

# ---- stage 1: build the web app (dist/web-pwa) with the repo's own no-bundler build script ----
FROM node:22-alpine AS web
WORKDIR /deps
# Only the three browser libraries the build vendors (exact versions from scripts/build-web.js); no app dependencies.
RUN npm install --no-audit --no-fund --ignore-scripts --loglevel=error sortablejs@1.15.2 marked@12.0.2 dompurify@3.1.6
WORKDIR /src
COPY package.json ./
COPY scripts ./scripts
COPY app ./app
COPY server/client ./server/client
RUN cp -r /deps/node_modules ./node_modules && node scripts/build-web.js pwa --out /web

# ---- stage 2: the server ----
FROM node:22-alpine
ENV NODE_ENV=production \
    TRELLIS_SYNC_DATA_DIR=/data \
    PORT=8787
WORKDIR /app
COPY server/package.json ./
COPY server/src ./src
COPY server/vendor ./vendor
COPY server/client ./client
COPY server/scripts ./scripts
# Served at / (set TRELLIS_SYNC_WEB_DIR=off to turn it off).
COPY --from=web /web ./web
RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
CMD ["node", "src/server.js"]
