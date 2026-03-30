#!/bin/bash
set -e

# ─── Validação ────────────────────────────────────────────────────────────────
if [ -z "$MONGO_URI" ]; then
  echo "❌ MONGO_URI não definida. Defina no .env antes de rodar."
  exit 1
fi

DB="${MONGO_DB:-loadtest}"

echo "╔══════════════════════════════════════════════╗"
echo "║     MongoDB — Setup banco de dados           ║"
echo "╚══════════════════════════════════════════════╝"
echo "  DB alvo : $DB"
echo "  URI     : $(echo "$MONGO_URI" | sed 's|://[^:]*:[^@]*@|://***:***@|')"
echo ""

# ─── Testa conexão com o cluster externo ──────────────────────────────────────
echo "⏳ Testando conectividade com o cluster..."
for i in {1..10}; do
  if mongosh "$MONGO_URI" --quiet --eval "db.adminCommand('ping').ok" > /dev/null 2>&1; then
    echo "✅ Cluster acessível!"
    break
  fi
  if [ "$i" -eq 10 ]; then
    echo "❌ Não foi possível conectar ao cluster após $i tentativas."
    echo "   Verifique MONGO_URI no .env e a conectividade de rede."
    exit 1
  fi
  echo "  Tentativa $i/10 — aguardando 5s..."
  sleep 5
done

# ─── Exibe status do replica set ──────────────────────────────────────────────
echo ""
echo "📋 Status do replica set:"
mongosh "$MONGO_URI" --quiet --eval "
  try {
    const s = rs.status();
    s.members.forEach(m => print('  [' + m.stateStr.padEnd(10) + '] ' + m.name + '  health=' + m.health));
  } catch(e) {
    print('  (não foi possível obter status do RS: ' + e.message + ')');
  }
" 2>/dev/null || true

# ─── Cria banco, collections e índices ───────────────────────────────────────
echo ""
echo "📦 Criando collections e índices em [$DB]..."
mongosh "$MONGO_URI" --quiet --eval "
  const db = db.getSiblingDB('$DB');

  // ── Collections ────────────────────────────────────────────────────────────
  const existing = db.listCollectionNames();
  const collections = ['users', 'orders', 'products', 'events'];
  collections.forEach(col => {
    if (!existing.includes(col)) {
      db.createCollection(col);
      print('  ✅ Collection criada: ' + col);
    } else {
      print('  ⏭  Collection já existe: ' + col);
    }
  });

  // ── Índices: users ─────────────────────────────────────────────────────────
  db.users.createIndex({ email: 1 },          { unique: true, name: 'idx_users_email' });
  db.users.createIndex({ status: 1 },         { name: 'idx_users_status' });
  db.users.createIndex({ createdAt: 1 },      { name: 'idx_users_createdAt' });
  db.users.createIndex({ 'address.city': 1 }, { name: 'idx_users_city' });
  print('  ✅ Índices [users] criados');

  // ── Índices: orders ────────────────────────────────────────────────────────
  db.orders.createIndex({ userId: 1 },               { name: 'idx_orders_userId' });
  db.orders.createIndex({ status: 1 },               { name: 'idx_orders_status' });
  db.orders.createIndex({ createdAt: -1 },           { name: 'idx_orders_createdAt' });
  db.orders.createIndex({ userId: 1, status: 1 },    { name: 'idx_orders_userId_status' });
  print('  ✅ Índices [orders] criados');

  // ── Índices: products ──────────────────────────────────────────────────────
  db.products.createIndex({ sku: 1 },      { unique: true, name: 'idx_products_sku' });
  db.products.createIndex({ category: 1 }, { name: 'idx_products_category' });
  db.products.createIndex({ price: 1 },    { name: 'idx_products_price' });
  db.products.createIndex({ active: 1 },   { name: 'idx_products_active' });
  print('  ✅ Índices [products] criados');

  // ── Índices: events ────────────────────────────────────────────────────────
  db.events.createIndex({ userId: 1 },    { name: 'idx_events_userId' });
  db.events.createIndex({ type: 1 },      { name: 'idx_events_type' });
  db.events.createIndex({ timestamp: -1 }, { name: 'idx_events_timestamp' });
  // TTL: eventos expiram após 24h
  db.events.createIndex(
    { timestamp: 1 },
    { expireAfterSeconds: 86400, name: 'idx_events_ttl' }
  );
  print('  ✅ Índices [events] criados (TTL 24h ativo)');
"

# ─── Cria usuário dedicado para o loadtest (opcional) ─────────────────────────
if [ -n "$LOADTEST_USER" ] && [ -n "$LOADTEST_PASS" ]; then
  echo ""
  echo "👤 Criando usuário dedicado [$LOADTEST_USER]..."
  mongosh "$MONGO_URI" --quiet --eval "
    const admin = db.getSiblingDB('admin');
    const exists = admin.system.users.findOne({ user: '$LOADTEST_USER', db: '$DB' });
    if (exists) {
      print('  ⏭  Usuário já existe, pulando criação.');
    } else {
      db.getSiblingDB('$DB').createUser({
        user: '$LOADTEST_USER',
        pwd:  '$LOADTEST_PASS',
        roles: [
          { role: 'readWrite', db: '$DB' },
          { role: 'dbAdmin',   db: '$DB' }
        ]
      });
      print('  ✅ Usuário [$LOADTEST_USER] criado com roles readWrite + dbAdmin em [$DB]');
    }
  "
else
  echo ""
  echo "ℹ️  LOADTEST_USER/LOADTEST_PASS não definidos — usando credenciais do MONGO_URI."
fi

# ─── Resumo final ─────────────────────────────────────────────────────────────
echo ""
echo "📊 Collections e índices em [$DB]:"
mongosh "$MONGO_URI" --quiet --eval "
  const db = db.getSiblingDB('$DB');
  db.listCollectionNames().forEach(col => {
    const idxCount = db.getCollection(col).getIndexes().length;
    const docCount = db.getCollection(col).estimatedDocumentCount();
    print('  ' + col.padEnd(12) + '  índices=' + idxCount + '  docs=' + docCount);
  });
"

echo ""
echo "🎉 Setup concluído! O banco [$DB] está pronto para os testes."
echo ""
