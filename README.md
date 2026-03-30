# MongoDB Replica Set — Load Test Suite

Suite de testes de carga para validar um **cluster MongoDB replica set externo** antes de ir para produção.

Duas aplicações TypeScript:
- **Seeder** — popula o banco com volume realista de dados
- **Stress Tester** — reads/writes/updates massivos com monitoramento de failover em tempo real

O cluster MongoDB **não é gerenciado aqui**. Apenas o Redis (cache de métricas) roda localmente via Docker.

---

## Arquitetura

```
  Cluster externo (seu replica set)
  ┌──────────┐   ┌──────────┐   ┌──────────┐
  │  host1   │◄──│  host2   │◄──│  host3   │
  │ PRIMARY  │   │SECONDARY │   │SECONDARY │
  └──────────┘   └──────────┘   └──────────┘
       ▲                ▲
       │  MONGO_URI     │  (todos os hosts na URI)
       │                │
  ┌────┴────┐      ┌────┴────┐
  │ Seeder  │      │ Stress  │   ← containers locais
  └────┬────┘      └────┬────┘
       └────────┬───────┘
                ▼
           ┌─────────┐
           │  Redis  │  ← métricas (local)
           └─────────┘
```

**Collections criadas em `loadtest`:**

| Collection | % do volume | Índices |
|------------|-------------|---------|
| `users`    | 20%         | email (unique), status, createdAt, city |
| `orders`   | 35%         | userId, status, createdAt, userId+status |
| `products` | 5%          | sku (unique), category, price, active |
| `events`   | 40%         | userId, type, timestamp, TTL 24h |

---

## Pré-requisitos

- Docker + Docker Compose v2
- Acesso de rede ao cluster MongoDB externo a partir da máquina local
- `make` (opcional)

---

## Configuração

Edite o `.env` antes de qualquer comando:

```bash
# URI completa apontando para TODOS os nós do replica set
MONGO_URI=mongodb://admin:senha@host1:27017,host2:27017,host3:27017/?replicaSet=rs0&authSource=admin
MONGO_DB=loadtest

# Usuário dedicado (opcional — cria um usuário só para os testes)
LOADTEST_USER=loadtest_user
LOADTEST_PASS=loadtest_pass123
```

> **URI com todos os hosts** é obrigatório para que o driver faça failover automático.  
> URI apontando para um único host **não** serve para teste de resiliência.

---

## Fluxo de uso

### 1. Setup do banco (uma vez)

```bash
make setup
```

Conecta no cluster externo e cria:
- Banco `loadtest` (ou o nome definido em `MONGO_DB`)
- Collections: `users`, `orders`, `products`, `events`
- Todos os índices (incluindo TTL em `events`)
- Usuário dedicado (se `LOADTEST_USER` estiver definido)

### 2. Subir o Redis local

```bash
make redis
# ou já é iniciado automaticamente pelo seeder/stress via depends_on
```

### 3. Popular o banco

```bash
make seeder

# Customizado:
TOTAL_DOCS=500000 BATCH_SIZE=1000 CONCURRENCY=20 make seeder
```

### 4. Rodar o stress test

```bash
# Terminal 1
make stress

# Customizado:
READ_WORKERS=40 WRITE_WORKERS=20 UPDATE_WORKERS=20 DURATION_SECONDS=600 make stress
```

---

## Simulação de falhas

Execute no **terminal 2** enquanto o stress test roda no terminal 1.  
Os comandos são contra o **seu cluster** — adapte os nomes/IPs conforme necessário.

### Derrubar um secundário
```bash
# No host do secundário:
systemctl stop mongod        # ou docker stop <container>

# Observar no stress: taxa de erro permanece baixa,
# reads redistribuem para os outros nós automaticamente.

systemctl start mongod       # restaura
```

### Forçar failover do PRIMARY
```bash
# No host do primário:
systemctl stop mongod

# Observar no stress:
#   [RSMonitor] 🔄 FAILOVER DETECTADO! Novo PRIMARY: host2:27017
#   Taxa de erro sobe brevemente (~10-30s) durante a eleição
#   retryWrites reexecuta ops automaticamente após eleição

systemctl start mongod       # volta como SECONDARY
```

### Stepdown suave (sem parar o processo)
```bash
make rs-detail               # identifica o PRIMARY atual

# Conecte no PRIMARY e force stepdown:
mongosh "mongodb://admin:senha@<primary-host>:27017/admin" \
  --eval "rs.stepDown(10)"

# Eleição ocorre sem derrubar nenhum nó
```

### Perda de quórum (dois nós fora)
```bash
# Para os dois secundários
systemctl stop mongod        # no host2
systemctl stop mongod        # no host3

# Observar:
#   [RSMonitor] ⚠️  SEM PRIMARY no momento!
#   Writes param completamente (sem quórum)
#   Reads "local" ainda funcionam, reads "majority" param

# Restaura
systemctl start mongod       # host2 e host3
```

---

## Diagnóstico

```bash
make rs-status     # lista nós e estados resumidos
make rs-detail     # mostra lags de replicação e term atual
```

---

## Parâmetros configuráveis

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `MONGO_URI` | — | **Obrigatório.** URI completa do replica set |
| `MONGO_DB` | `loadtest` | Nome do banco |
| `TOTAL_DOCS` | `100000` | Total de docs no seeder |
| `BATCH_SIZE` | `500` | Docs por batch no seeder |
| `CONCURRENCY` | `10` | Batches em paralelo no seeder |
| `READ_WORKERS` | `20` | Workers de leitura |
| `WRITE_WORKERS` | `10` | Workers de escrita |
| `UPDATE_WORKERS` | `10` | Workers de atualização |
| `DURATION_SECONDS` | `300` | Duração do stress test |
| `READ_CONCERN` | `majority` | `local` / `majority` / `available` |
| `WRITE_CONCERN` | `majority` | `majority` / `1` / `2` / `3` |

---

## Critério de aprovação

O stress test finaliza com **exit 0** (aprovado) se a taxa de erros ficar abaixo de **5%**.

| Cenário | Taxa esperada |
|---------|--------------|
| Operação normal | < 1% |
| Durante failover (janela de ~10–30s) | 1–5% |
| Problemas de configuração | > 5% |

---

## Limpeza

```bash
make clean         # remove containers locais e volume Redis
                   # NÃO toca no cluster externo nem nos dados
```
