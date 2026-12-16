# syntax=docker/dockerfile:1
# Image dịch vụ @cinema/notification – build context là GỐC REPO:
#   docker compose build notification
#   docker build -f services/notification/Dockerfile -t cinema-notification .

# ---- Cài dependency production cho riêng workspace này (tận dụng cache layer) ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/observability/package.json packages/observability/
COPY packages/shared-schemas/package.json packages/shared-schemas/
COPY services/notification/package.json services/notification/
RUN npm ci --omit=dev --workspace=@cinema/notification --ignore-scripts --no-audit --no-fund

# ---- Image chạy thật ----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    NPM_CONFIG_FUND=false
WORKDIR /app
COPY --from=deps --chown=node:node /app ./
COPY --chown=node:node packages/observability ./packages/observability
COPY --chown=node:node packages/shared-schemas ./packages/shared-schemas
COPY --chown=node:node services/notification ./services/notification
COPY --chmod=755 docker/service-entrypoint.sh /usr/local/bin/service-entrypoint.sh

USER node
WORKDIR /app/services/notification
EXPOSE 3002
ENTRYPOINT ["/usr/local/bin/service-entrypoint.sh"]
CMD ["node", "src/server.js"]
