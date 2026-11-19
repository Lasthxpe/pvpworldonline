# syntax=docker/dockerfile:1.19
ARG NODE_BASE=node:24.22.3-bookworm-slim
FROM ${NODE_BASE}
USER root
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile
COPY --chown=node:node assets/country/ ./assets/country/
COPY --chown=node:node --exclude=assets/country . .
ARG REVISION
LABEL org.opencontainers.image.revision=${REVISION}
RUN test -n "$REVISION" && printf '%s\n' "$REVISION" > /app/REVISION && node scripts/build-browser-importmap.mjs && mkdir -p /app/data/world-tiles-v1 && chown -R node:node /app/data
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8770
EXPOSE 8770
CMD ["node", "server.js"]
