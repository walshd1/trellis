# Trellis Sync Server + the Trellis web app (PWA build) in one small image (package o-ops hardening).
# Build from the REPOSITORY ROOT (the web app lives in ../app):
#   docker build -f server/Dockerfile -t trellis-sync .
# Behind a Docker Hub rate limit, pull the same base image (same digest) through a mirror:
#   docker build -f server/Dockerfile --build-arg NODE_IMAGE=mirror.gcr.io/library/node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 -t trellis-sync .
#   (public.ecr.aws/docker/library/node:24-alpine@sha256:… works too)
#
# What the image is (docs/OPERATIONS.md "Docker hardening"):
#  - the base image is pinned by digest (a multi-arch index: linux/amd64 and linux/arm64 resolve from the same digest);
#  - the runtime stage is FROM scratch: the node binary, the C/C++ runtime it links (musl, libstdc++, libgcc), the CA
#    bundle, the server and the web app. No shell, no package manager, no wget: the HEALTHCHECK is a Node script;
#  - it runs as the numeric user 1000:1000 (the same id as the `node` user of earlier images, so existing /data volumes
#    keep working without a chown);
#  - it writes only under /data (the volume) and /tmp (mount a tmpfs), so it runs with a read-only root file system;
#  - the server handles SIGTERM itself (graceful drain, TRELLIS_SHUTDOWN_GRACE_MS, default 20 s) and starts no child
#    processes in its default configuration; run with `--init` (Compose: `init: true`) if you turn on document
#    conversion (TRELLIS_SYNC_LIBREOFFICE), which spawns a converter.
#
# Bumping the base image: look up the new digest of the tag (it is the index digest, the same on every mirror):
#   docker buildx imagetools inspect node:24-alpine        (first lines: "Digest: sha256:…")
# then replace the digest below and in the comment above, rebuild, run `node --test deploy/test/docker-static.test.js` and the
# container test (deploy/test/README.md). Dependabot (docker ecosystem) proposes the bump in a pull request.
ARG NODE_IMAGE=node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4

# ---- stage 1: build the web app (dist/web-pwa) with the repo's own no-bundler build script ----
FROM ${NODE_IMAGE} AS web
WORKDIR /src
COPY package.json ./
COPY scripts ./scripts
# Only the browser libraries the build vendors, at the exact versions scripts/build-web.js VENDOR pins (it checks each file
# against its SHA-384, so a drifting version here would make the build fetch from the CDN instead), plus `typescript` at
# the exact version package.json's devDependencies pin: scripts/bundle.js reads the scripts with its parser to bundle
# and minify them (docs/build.md). No app dependencies.
# Behind a TLS-inspecting proxy, pass its CA as a build secret (never baked into a layer) and the proxy as a build arg:
#   docker build --secret id=build_ca,src=/path/ca.pem --build-arg HTTPS_PROXY=http://proxy:3128 --network host …
RUN --mount=type=secret,id=build_ca,required=false \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    mkdir /deps && cd /deps && npm install --no-audit --no-fund --ignore-scripts --loglevel=error \
      $(node -p 'require("/src/scripts/build-web.js").VENDOR.filter(v => !v.optional).map(v => v.pkg + "@" + v.version).concat("typescript@" + require("/src/package.json").devDependencies.typescript).join(" ")')
COPY app ./app
COPY server/client ./server/client
RUN cp -r /deps/node_modules ./node_modules && node scripts/build-web.js pwa --out /web

# ---- stage 1b: the server's npm packages, exactly as server/package-lock.json names them (versions and hashes; no
# install scripts run). scripts/server-deps.test.js keeps the list short and named. ----
FROM ${NODE_IMAGE} AS serverdeps
WORKDIR /srv
COPY server/package.json server/package-lock.json ./
RUN --mount=type=secret,id=build_ca,required=false \
    if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error

# ---- stage 2: the runtime file system (node, its shared libraries, CA bundle, users, writable dirs) ----
FROM ${NODE_IMAGE} AS rootfs
RUN set -eu; R=/rootfs; \
    mkdir -p $R/usr/local/bin $R/lib $R/usr/lib $R/etc/ssl/certs $R/data $R/tmp $R/app; \
    cp /usr/local/bin/node $R/usr/local/bin/node; \
    cp -a /lib/ld-musl-*.so.1 $R/lib/; \
    for f in /lib/libc.musl-*.so.1; do if [ -e "$f" ]; then cp -a "$f" $R/lib/; fi; done; \
    cp -L /usr/lib/libstdc++.so.6 /usr/lib/libgcc_s.so.1 $R/usr/lib/; \
    cp /etc/ssl/certs/ca-certificates.crt $R/etc/ssl/certs/; \
    # the package records of exactly what is copied (and the OS release), so Trivy / Grype / syft see the Alpine
    # libraries the image ships and nothing it does not
    mkdir -p $R/lib/apk/db; cp /etc/os-release /etc/alpine-release $R/etc/; \
    awk 'BEGIN { RS = ""; ORS = "\n\n" } /(^|\n)P:(musl|libstdc\+\+|libgcc|ca-certificates-bundle)\n/' /lib/apk/db/installed > $R/lib/apk/db/installed; \
    test "$(grep -c '^P:' $R/lib/apk/db/installed)" -eq 4; \
    echo 'trellis:x:1000:1000:trellis:/data:/sbin/nologin' > $R/etc/passwd; \
    echo 'trellis:x:1000:' > $R/etc/group; \
    chown 1000:1000 $R/data && chmod 0700 $R/data && chmod 1777 $R/tmp

# ---- stage 3: the server (no shell, no package manager) ----
FROM scratch
ARG VERSION=dev
ARG REVISION=unknown
ARG CREATED=unknown
LABEL org.opencontainers.image.title="trellis-sync-server" \
      org.opencontainers.image.description="Trellis sync server and web app: one Node process per data directory" \
      org.opencontainers.image.source="https://github.com/walshd1/trellis" \
      org.opencontainers.image.documentation="https://github.com/walshd1/trellis/blob/main/docs/OPERATIONS.md" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.vendor="Trellis" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.created="${CREATED}" \
      org.opencontainers.image.base.name="scratch (node from node:24-alpine)"
COPY --from=rootfs /rootfs/ /
WORKDIR /app
COPY server/package.json ./
COPY --from=serverdeps /srv/node_modules ./node_modules
COPY server/src ./src
COPY server/vendor ./vendor
COPY server/client ./client
COPY server/scripts ./scripts
# Served at / (set TRELLIS_SYNC_WEB_DIR=off to turn it off).
COPY --from=web /web ./web
ENV NODE_ENV=production \
    TRELLIS_SYNC_DATA_DIR=/data \
    PORT=8787 \
    TMPDIR=/tmp \
    HOME=/tmp
USER 1000:1000
VOLUME ["/data"]
# 8787: the API and web app; 9464: the metrics listener (only with TRELLIS_METRICS=1 and TRELLIS_METRICS_ADDR=0.0.0.0:9464,
# which needs TRELLIS_METRICS_TOKEN_FILE)
EXPOSE 8787 9464
STOPSIGNAL SIGTERM
# /ready: 200 on a ready primary; a warm standby (503 "standby") counts as healthy (src/healthcheck.js)
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["/usr/local/bin/node", "/app/src/healthcheck.js"]
# trellis-sync-server [serve | standby … | promote | backup … | restore … | verify … | admin … | audit verify]
ENTRYPOINT ["/usr/local/bin/node", "/app/src/server.js"]
