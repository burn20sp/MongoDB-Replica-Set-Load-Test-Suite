import { MongoConnection } from '../../shared/src/mongo';
import { MetricsStore } from '../../shared/src/metrics';
import { ReadWorker } from './worker.read';
import { WriteWorker } from './worker.write';
import { UpdateWorker } from './worker.update';
import { LiveReporter } from './reporter';
import { ReplicaSetMonitor } from './rs-monitor';
import { loadConfig } from './config';
import { IWorker } from './worker.base';

// ─── Utilitários ─────────────────────────────────────────────────────────────

function elapsed(startMs: number) {
  const s = Math.round((Date.now() - startMs) / 1000);
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}

function printBanner(cfg: ReturnType<typeof loadConfig>) {
  console.log('\n╔════════════════════════════════════════════════╗');
  console.log('║    MongoDB Replica Set — STRESS TESTER        ║');
  console.log('╚════════════════════════════════════════════════╝');
  console.log(`  Workers READ    : ${cfg.readWorkers}`);
  console.log(`  Workers WRITE   : ${cfg.writeWorkers}`);
  console.log(`  Workers UPDATE  : ${cfg.updateWorkers}`);
  console.log(`  Duração         : ${cfg.durationSeconds}s`);
  console.log(`  Read concern    : ${cfg.readConcern}`);
  console.log(`  Write concern   : ${cfg.writeConcern}`);
  console.log(`  URI             : ${cfg.mongoUri.replace(/:([^@]+)@/, ':***@')}`);
  console.log('');
  console.log('  ⚠️   Pode simular falhas agora:');
  console.log('  docker stop mongo2          # derruba secundário');
  console.log('  docker stop mongo1          # derruba primário (failover!)');
  console.log('  docker start mongo1 mongo2  # restaura nós');
  console.log('');
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const cfg = loadConfig();
  printBanner(cfg);

  // Conexões
  const mongo = MongoConnection.getInstance({
    uri: cfg.mongoUri,
    dbName: cfg.mongoDb,
    readConcern: cfg.readConcern,
    writeConcern: cfg.writeConcern,
    readPreference: 'primaryPreferred',
  });
  await mongo.connect();
  const db = mongo.getDb();

  const metricsStore = MetricsStore.getInstance(cfg.redisHost, cfg.redisPort);
  await metricsStore.connect();
  await metricsStore.reset();

  // Monitor do replica set
  const rsMonitor = new ReplicaSetMonitor(mongo.getClient(), 3000);
  await rsMonitor.printDetailed();
  rsMonitor.start();

  // Reporter de métricas ao vivo
  const reporter = new LiveReporter(metricsStore, 5000);
  reporter.start();

  // AbortController para sinalizar fim aos workers
  const controller = new AbortController();
  const { signal } = controller;

  // Instancia workers
  const workers: IWorker[] = [
    ...Array.from({ length: cfg.readWorkers }, () => new ReadWorker(db, metricsStore)),
    ...Array.from({ length: cfg.writeWorkers }, () => new WriteWorker(db, metricsStore)),
    ...Array.from({ length: cfg.updateWorkers }, () => new UpdateWorker(db, metricsStore)),
  ];

  console.log(`\n🚀 Iniciando ${workers.length} workers por ${cfg.durationSeconds}s...\n`);
  const globalStart = Date.now();

  // Dispara todos os workers em paralelo
  const workerPromises = workers.map((w) => w.run(signal));

  // Timer de duração
  const timer = setTimeout(() => {
    console.log('\n\n⏱️  Tempo esgotado — encerrando workers...');
    controller.abort();
  }, cfg.durationSeconds * 1000);

  // Graceful shutdown em SIGINT
  process.on('SIGINT', () => {
    console.log('\n\n🛑 SIGINT recebido — encerrando...');
    clearTimeout(timer);
    controller.abort();
  });

  // Aguarda todos os workers terminarem
  await Promise.allSettled(workerPromises);

  // Para os monitores
  rsMonitor.stop();
  reporter.stop();

  // Status final do replica set
  await rsMonitor.printDetailed();

  // Relatório final
  const metrics = await metricsStore.getMetrics();
  const totalWorkers = cfg.readWorkers + cfg.writeWorkers + cfg.updateWorkers;

  console.log('\n╔════════════════════════════════════════════════╗');
  console.log('║          RELATÓRIO FINAL DO STRESS TEST        ║');
  console.log('╚════════════════════════════════════════════════╝');
  console.log(`  Duração real    : ${elapsed(globalStart)}`);
  console.log(`  Workers totais  : ${totalWorkers}`);
  console.log(`  Total ops       : ${metrics.totalOps.toLocaleString()}`);
  console.log(`  Sucesso         : ${metrics.successOps.toLocaleString()}`);
  console.log(`  Falhas          : ${metrics.failedOps.toLocaleString()}`);
  const errRate = metrics.totalOps > 0
    ? ((metrics.failedOps / metrics.totalOps) * 100).toFixed(2)
    : '0.00';
  console.log(`  Taxa de erro    : ${errRate}%`);
  console.log(`  OPS/s médio     : ${metrics.opsPerSecond}`);
  console.log(`  Latência média  : ${metrics.avgDurationMs}ms`);
  console.log(`  p50             : ${metrics.p50Ms}ms`);
  console.log(`  p95             : ${metrics.p95Ms}ms`);
  console.log(`  p99             : ${metrics.p99Ms}ms`);

  console.log('\n  Por operação:');
  for (const [op, stats] of Object.entries(metrics.byOperation)) {
    console.log(`    ${op.padEnd(10)}: ${stats.count.toLocaleString().padStart(9)} ops | avg=${stats.avgMs.toFixed(1)}ms | erros=${stats.errors}`);
  }

  console.log('\n  Por collection:');
  for (const [col, count] of Object.entries(metrics.byCollection)) {
    console.log(`    ${col.padEnd(12)}: ${count.toLocaleString().padStart(9)} ops`);
  }

  const passed = parseFloat(errRate) < 5;
  console.log(`\n${passed ? '✅ RESULTADO: APROVADO' : '❌ RESULTADO: REPROVADO'} (taxa de erro ${errRate}% — threshold 5%)`);
  console.log('\n🏁 Stress test concluído!\n');

  await mongo.disconnect();
  await metricsStore.disconnect();
  process.exit(passed ? 0 : 1);
}

main().catch((err) => {
  console.error('❌ Erro fatal no stress tester:', err);
  process.exit(1);
});
