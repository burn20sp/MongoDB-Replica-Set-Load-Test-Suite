#!/bin/bash
set -e

echo "⏳ Aguardando mongo1 estar pronto..."
sleep 5

echo "🔧 Iniciando replica set rs0..."
mongosh --host mongo1:27017 \
  -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASS" \
  --authenticationDatabase admin \
  --eval "
    try {
      rs.status();
      print('Replica set já iniciado.');
    } catch(e) {
      rs.initiate({
        _id: 'rs0',
        members: [
          { _id: 0, host: 'mongo1:27017', priority: 2 },
          { _id: 1, host: 'mongo2:27017', priority: 1 },
          { _id: 2, host: 'mongo3:27017', priority: 1 }
        ]
      });
      print('Replica set iniciado com sucesso!');
    }
  "

echo "⏳ Aguardando PRIMARY ser eleito..."
for i in {1..30}; do
  STATE=$(mongosh --host mongo1:27017 \
    -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASS" \
    --authenticationDatabase admin --quiet \
    --eval "rs.status().myState" 2>/dev/null || echo "0")
  if [ "$STATE" = "1" ]; then
    echo "✅ PRIMARY eleito em mongo1!"
    break
  fi
  echo "  Estado atual: $STATE — tentativa $i/30..."
  sleep 3
done

echo "📦 Criando banco loadtest e collections com índices..."
mongosh --host mongo1:27017 \
  -u "$MONGO_ROOT_USER" -p "$MONGO_ROOT_PASS" \
  --authenticationDatabase admin \
  --eval "
    use loadtest;

    // Collections
    db.createCollection('users');
    db.createCollection('orders');
    db.createCollection('products');
    db.createCollection('events');

    // Índices users
    db.users.createIndex({ email: 1 }, { unique: true });
    db.users.createIndex({ status: 1 });
    db.users.createIndex({ createdAt: 1 });
    db.users.createIndex({ 'address.city': 1 });

    // Índices orders
    db.orders.createIndex({ userId: 1 });
    db.orders.createIndex({ status: 1 });
    db.orders.createIndex({ createdAt: -1 });
    db.orders.createIndex({ userId: 1, status: 1 });

    // Índices products
    db.products.createIndex({ sku: 1 }, { unique: true });
    db.products.createIndex({ category: 1 });
    db.products.createIndex({ price: 1 });

    // Índices events
    db.events.createIndex({ userId: 1 });
    db.events.createIndex({ type: 1 });
    db.events.createIndex({ timestamp: -1 });
    db.events.createIndex({ timestamp: 1 }, { expireAfterSeconds: 86400 });

    print('✅ Collections e índices criados!');
  "

echo "🎉 Replica set pronto para uso!"
