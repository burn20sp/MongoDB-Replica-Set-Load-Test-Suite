import { ObjectId, Collection, BulkWriteOptions } from 'mongodb';
import pLimit from 'p-limit';
import { MongoConnection } from '../../shared/src/mongo';
import { MetricsStore } from '../../shared/src/metrics';
import { makeUser, makeProduct, makeOrder, makeEvent } from '../../shared/src/faker';
import { User, Product } from '../../shared/src/types';
import { loadConfig } from './config';

// ─── Utilitários ─────────────────────────────────────────────────────────────

function elapsed(start: number) {
  const s = ((Date.now() - start) / 1000).toFixed(1);
  return `${s}s`;
}

function printProgress(label: string, done: number, total: number, startMs: number) {
  const pct = ((done / total) * 100).toFixed(1);
  const rate = (done / ((Date.now() - startMs) / 1000)).toFixed(0);
  process.stdout.write(`\r  📦 ${label}: ${done.toLocaleString()}/${total.toLocaleString()} (${pct}%) — ${rate} docs/s   `);
}

// ─── Seeder de cada collection ────────────────────────────────────────────────

async function seedCollection<T extends object>(
  label: string,
  collection: Collection<T>,
  total: number,
  batchSize: number,
  concurrency: number,
  generator: () => Omit<T, '_id'>,
  metrics: MetricsStore,
): Promise<ObjectId[]> {
  const insertedIds: ObjectId[] = [];
  const limit = pLimit(concurrency);
  const batches = Math.ceil(total / batchSize);
  let done = 0;
  const startMs = Date.now();

  console.log(`\n▶ Seeding [${label}] — ${total.toLocaleString()} docs em ${batches} batches (concurrency=${concurrency})`);

  const tasks = Array.from({ length: batches }, (_, i) =>
    limit(async () => {
      const remaining = total - i * batchSize;
      const size = Math.min(batchSize, remaining);
      const docs = Array.from({ length: size }, () => ({ ...generator(), _id: new ObjectId() })) as T[];

      const t0 = Date.now();
      try {
        const opts: BulkWriteOptions = { ordered: false }; // continua mesmo com erros parciais
        const result = await collection.insertMany(docs as any[], opts);
        const ids = Object.values(result.insertedIds) as ObjectId[];
        insertedIds.push(...ids);
        done += ids.length;
        await metrics.record({ operation: 'insert', collection: label, durationMs: Date.now() - t0, success: true, timestamp: new Date() });
      } catch (err: any) {
        // BulkWriteError parcial: pega os que foram inseridos
        if (err.insertedCount > 0) {
          done += err.insertedCount;
        }
        await metrics.record({ operation: 'insert', collection: label, durationMs: Date.now() - t0, success: false, error: err.message, timestamp: new Date() });
      }
      printProgress(label, done, total, startMs);
    }),
  );

  await Promise.all(tasks);
  console.log(`\n  ✅ [${label}] concluído em ${elapsed(startMs)} — ${insertedIds.length.toLocaleString()} docs inseridos`);
  return insertedIds;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const cfg = loadConfig();
  console.log('\n╔══════════════════════════════════════╗');
  console.log('║     MongoDB Replica Set — SEEDER     ║');
  console.log('╚══════════════════════════════════════╝');
  console.log(`  Total docs alvo : ${cfg.totalDocs.toLocaleString()}`);
  console.log(`  Batch size       : ${cfg.batchSize}`);
  console.log(`  Concurrency      : ${cfg.concurrency}`);
  console.log(`  URI              : ${cfg.mongoUri.replace(/:([^@]+)@/, ':***@')}\n`);

  // Conexões
  const mongo = MongoConnection.getInstance({ uri: cfg.mongoUri, dbName: cfg.mongoDb });
  await mongo.connect();
  const db = mongo.getDb();

  const metricsStore = MetricsStore.getInstance(cfg.redisHost, cfg.redisPort);
  await metricsStore.connect();
  await metricsStore.reset();

  const globalStart = Date.now();

  try {
    // 1. Products (referência para os orders)
    const productIds = await seedCollection<Product>(
      'products',
      db.collection('products'),
      Math.floor(cfg.totalDocs * 0.05), // 5% do total
      cfg.batchSize,
      cfg.concurrency,
      makeProduct,
      metricsStore,
    );

    // 2. Users
    const userIds = await seedCollection<User>(
      'users',
      db.collection('users'),
      Math.floor(cfg.totalDocs * 0.20), // 20%
      cfg.batchSize,
      cfg.concurrency,
      makeUser,
      metricsStore,
    );

    // 3. Orders (referencia users + products)
    await seedCollection(
      'orders',
      db.collection('orders'),
      Math.floor(cfg.totalDocs * 0.35), // 35%
      cfg.batchSize,
      cfg.concurrency,
      () => makeOrder(
        userIds[Math.floor(Math.random() * userIds.length)],
        productIds.slice(0, Math.min(50, productIds.length)),
      ),
      metricsStore,
    );

    // 4. Events (maior volume)
    await seedCollection(
      'events',
      db.collection('events'),
      Math.floor(cfg.totalDocs * 0.40), // 40%
      cfg.batchSize,
      cfg.concurrency,
      () => makeEvent(userIds[Math.floor(Math.random() * userIds.length)]),
      metricsStore,
    );

    // Relatório final
    const metrics = await metricsStore.getMetrics();
    console.log('\n╔══════════════════════════════════════╗');
    console.log('║          RELATÓRIO FINAL              ║');
    console.log('╚══════════════════════════════════════╝');
    console.log(`  Total inserções : ${metrics.totalOps.toLocaleString()}`);
    console.log(`  Sucesso         : ${metrics.successOps.toLocaleString()}`);
    console.log(`  Falhas          : ${metrics.failedOps.toLocaleString()}`);
    console.log(`  Média           : ${metrics.avgDurationMs}ms/batch`);
    console.log(`  p95             : ${metrics.p95Ms}ms`);
    console.log(`  p99             : ${metrics.p99Ms}ms`);
    console.log(`  Throughput      : ${metrics.opsPerSecond} ops/s`);
    console.log(`  Tempo total     : ${elapsed(globalStart)}`);
    console.log('\n  Por collection:');
    for (const [col, count] of Object.entries(metrics.byCollection)) {
      console.log(`    ${col.padEnd(12)}: ${count.toLocaleString()} ops`);
    }
    console.log('\n🎉 Seeding concluído!\n');

  } finally {
    await mongo.disconnect();
    await metricsStore.disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Erro fatal no seeder:', err);
  process.exit(1);
});
