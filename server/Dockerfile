# Trellis Sync Server — small, dependency-free Node service.
FROM node:22-alpine
ENV NODE_ENV=production \
    TRELLIS_SYNC_DATA_DIR=/data \
    PORT=8787
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY vendor ./vendor
COPY client ./client
COPY scripts ./scripts
RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health" >/dev/null || exit 1
CMD ["node", "src/server.js"]
