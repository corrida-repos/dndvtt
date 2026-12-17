FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node . .
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
 && npm ci --no-audit && npm run build && npm prune --omit=dev --no-audit \
 && apt-get purge -y --auto-remove python3 make g++ && rm -rf /var/lib/apt/lists/* /root/.npm \
 && mkdir -p data backups && chown node:node data backups
USER node
CMD ["node","--import","tsx","server.ts"]
