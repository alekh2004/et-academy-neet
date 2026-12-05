# --- build stage not needed (pure node) ---
FROM node:20-alpine

WORKDIR /app

# install dependencies first for better layer caching
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# app code
COPY server ./server
COPY public ./public

# persistent data (users, call logs, recordings) — mount a volume here in production
ENV DATA_DIR=/data
RUN mkdir -p /data
VOLUME ["/data"]

ENV NODE_ENV=production
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server/index.js"]
