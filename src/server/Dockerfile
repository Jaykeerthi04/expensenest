FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    PORT=5000

WORKDIR /app

COPY --chown=node:node src/server/package.json src/server/package-lock.json ./
RUN chown node:node /app
USER node
RUN npm ci --omit=dev --no-audit --no-fund

COPY --chown=node:node src/server/index.js src/server/env.js src/server/app.js ./
COPY --chown=node:node src/server/validation ./validation
COPY --chown=node:node src/server/models ./models

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:5000/api/health/ready').then((response) => process.exit(response.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "index.js"]
