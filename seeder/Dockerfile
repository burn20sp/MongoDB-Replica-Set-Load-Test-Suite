FROM node:20-alpine AS builder
WORKDIR /app

# Instala dependências na raiz (cobre shared + seeder)
COPY package.json ./
RUN npm install

# Copia fontes
COPY shared/src  ./shared/src
COPY seeder/src  ./seeder/src
COPY seeder/tsconfig.json ./seeder/

# Compila a partir do diretório do seeder
WORKDIR /app/seeder
RUN npx tsc

# ─── Runtime ──────────────────────────────────────────────────────────────────
FROM node:20-alpine
WORKDIR /app

COPY --from=builder /app/node_modules  ./node_modules
COPY --from=builder /app/seeder/dist   ./dist

CMD ["node", "dist/seeder/src/index.js"]
