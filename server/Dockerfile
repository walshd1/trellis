# Trellis Sync Server + the Trellis web app (PWA build) in one small, dependency-free Node image.
# Build from the REPOSITORY ROOT (the web app lives in ../app):
#   docker build -f server/Dockerfile -t trellis-sync .
# docker compose (server/docker-compose.yml) already uses the repository root as its build context.

# ---- stage 1: build the web app (dist/web-pwa) with the repo's own no-bundler build script ----
FROM node:22-alpine AS web
WORKDIR /src
COPY package.json ./
COPY scripts ./scripts
# Only the browser libraries the build vendors, at the exact versions scripts/build-web.js VENDOR pins (it checks each file
# against its SHA-384, so a drifting version here would make the build fetch from the CDN instead); no app dependencies.
RUN mkdir /deps && cd /deps && npm install --no-audit --no-fund --ignore-scripts --loglevel=error \
      $(node -p 'require("/src/scripts/build-web.js").VENDOR.filter(v => !v.optional).map(v => v.pkg + "@" + v.version).join(" ")')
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
