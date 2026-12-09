# Kasongo Fight Night - one container: game files + game server
# Build from the package root:  docker build -f deploy/Dockerfile -t kasongo-fight-night .
FROM node:20-alpine
WORKDIR /app
COPY game/ ./game/
COPY server/package.json server/package-lock.json* ./server/
RUN cd server && npm install --omit=dev --no-audit --no-fund
COPY server/ ./server/
ENV NODE_ENV=production PORT=8080 GAME_DIR=../game DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/health || exit 1
WORKDIR /app/server
USER node
CMD ["node", "server.js"]
