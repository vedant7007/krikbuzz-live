# One image, one URL: the match server also hands out the exported website.

FROM node:22-slim AS web
WORKDIR /client
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build
COPY server/scripts/precompress.mjs /tmp/
RUN node /tmp/precompress.mjs out

FROM node:22-alpine AS server
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/tsconfig.json server/tsconfig.build.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=4000 WEB_DIR=/app/web
COPY --from=server /app/package.json ./
COPY --from=server /app/node_modules ./node_modules
COPY --from=server /app/dist ./dist
COPY --from=web /client/out ./web
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" || exit 1
# Leaves room under the host's 512 MB for sockets and native memory. Node gets SIGTERM directly and saves before it stops.
CMD ["node", "--max-old-space-size=320", "dist/index.js"]
