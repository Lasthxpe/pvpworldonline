# syntax=docker/dockerfile:1.19
FROM node:24-bookworm-slim
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile
# Country data changes much less frequently than UI/server code.
COPY --chown=node:node assets/country/ ./assets/country/
COPY --chown=node:node --exclude=assets/country . .
RUN node scripts/build-browser-importmap.mjs
RUN mkdir -p /app/data/world-tiles-v1 && chown -R node:node /app/data
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8770
EXPOSE 8770
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD node -e "fetch('http://localhost:8770/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
