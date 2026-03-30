FROM node:20-alpine AS builder
WORKDIR /app

# Instala dependências na raiz (cobre shared + stress)
COPY package.json ./
RUN npm install

# Copia fontes
COPY shared/src  ./shared/src
COPY stress/src  ./stress/src
COPY stress/tsconfig.json ./stress/

# Compila a partir do diretório do stress
WORKDIR /app/stress
RUN npx tsc

# ─── Runtime ──────────────────────────────────────────────────────────────────
FROM node:20-alpine
WORKDIR /app

COPY --from=builder /app/node_modules  ./node_modules
COPY --from=builder /app/stress/dist   ./dist

CMD ["node", "dist/stress/src/index.js"]
