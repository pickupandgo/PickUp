# syntax=docker/dockerfile:1
#
# Targets:
#   runtime (default)  the API server
#   migrate            one-off job that applies database migrations
#
#   docker build -t multipleride-backend .
#   docker build --target migrate -t multipleride-backend-migrate .
#
# Configuration comes only from environment variables at run time (see .env.example).
# No secrets are baked into any image.

ARG NODE_IMAGE=node:24.21.0-alpine
ARG RUNTIME_NODE_IMAGE=node:24.23.0-alpine3.25@sha256:c20202e30389495313c0525dea9595a486ff2b09dda6bdf40bf95706e2498a54

# ---- dependencies, cached on the lockfile -----------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund

# ---- build: Prisma client + compiled JS, then drop everything not needed at run time -----
FROM deps AS build
COPY tsconfig.json tsconfig.build.json nest-cli.json prisma.config.ts ./
COPY prisma ./prisma
COPY src ./src
# --omit=optional also drops the Prisma CLI, Prisma Studio and TypeScript: they are optional
# peers of @prisma/client, so npm keeps them otherwise. The only other optional package is
# pg-cloudflare, which pg loads only on Cloudflare Workers.
RUN npm run build && npm prune --omit=dev --omit=optional --no-audit --no-fund

# ---- migrate: run with the MIGRATOR connection string, never the API one -----------------
FROM ${RUNTIME_NODE_IMAGE} AS migrate
RUN apk add --no-cache --upgrade openssl=3.5.10-r0 busybox=1.38.0-r9 busybox-binsh=1.38.0-r9 ssl_client=1.38.0-r9 \
    musl=1.2.6-r7 musl-utils=1.2.6-r7 libssl3=3.5.10-r0 libcrypto3=3.5.10-r0 zlib=1.4-r0
WORKDIR /app
ENV CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=true
COPY ops/migrator/package.json ops/migrator/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
 && node node_modules/@prisma/engines/scripts/postinstall.js
COPY prisma.config.ts ./
COPY prisma ./prisma
# This Prisma engine requires datasource configuration even for an offline schema diff.
# The unreachable build-only URL is command-scoped; it is never an image ENV or runtime default.
# Fetch/check the engine at build time so migration jobs need no download/write access later.
RUN DATABASE_URL=postgresql://build_only:unused@127.0.0.1:1/build_only \
    node node_modules/prisma/build/index.js migrate diff \
      --from-empty --to-schema prisma/schema.prisma --script > /tmp/migrator-schema.sql \
 && test -s /tmp/migrator-schema.sql \
 && rm /tmp/migrator-schema.sql
# Package managers are build tools. No service entrypoint invokes them.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
 && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /usr/local/bin/yarn /usr/local/bin/yarnpkg /sbin/apk
USER node
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

# ---- runtime: production dependencies and compiled code only, as a non-root user ---------
FROM ${RUNTIME_NODE_IMAGE} AS runtime
RUN apk add --no-cache --upgrade busybox=1.38.0-r9 busybox-binsh=1.38.0-r9 ssl_client=1.38.0-r9 \
    musl=1.2.6-r7 musl-utils=1.2.6-r7 libssl3=3.5.10-r0 libcrypto3=3.5.10-r0 zlib=1.4-r0
# Package managers are build tools. No service entrypoint invokes them.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* \
 && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /usr/local/bin/yarn /usr/local/bin/yarnpkg /sbin/apk
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
