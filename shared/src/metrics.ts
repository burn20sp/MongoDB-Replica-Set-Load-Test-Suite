import { createClient, RedisClientType } from 'redis';
import { AggregatedMetrics, OperationMetric } from './types';

const METRICS_KEY = 'loadtest:metrics';
const DURATIONS_KEY = 'loadtest:durations';
const MAX_DURATION_SAMPLES = 10000;

export class MetricsStore {
  private static instance: MetricsStore | null = null;
  private client!: RedisClientType;
  private startedAt: string = new Date().toISOString();

  private constructor(
    private readonly host: string,
    private readonly port: number,
  ) {}

  static getInstance(host = 'localhost', port = 6379): MetricsStore {
    if (!MetricsStore.instance) {
      MetricsStore.instance = new MetricsStore(host, port);
    }
    return MetricsStore.instance;
  }

  async connect(): Promise<void> {
    this.client = createClient({ socket: { host: this.host, port: this.port } }) as RedisClientType;
    this.client.on('error', (e: Error) => console.error('[Redis] Erro:', e.message));
    await this.client.connect();
    console.log('[Redis] ✅ Conectado');
  }

  async record(metric: OperationMetric): Promise<void> {
    const pipeline = this.client.multi();

    // Incrementa contadores no hash
    pipeline.hIncrBy(METRICS_KEY, 'totalOps', 1);
    if (metric.success) {
      pipeline.hIncrBy(METRICS_KEY, 'successOps', 1);
    } else {
      pipeline.hIncrBy(METRICS_KEY, 'failedOps', 1);
    }
    pipeline.hIncrBy(METRICS_KEY, `op:${metric.operation}:count`, 1);
    pipeline.hIncrBy(METRICS_KEY, `op:${metric.operation}:totalMs`, metric.durationMs);
    if (!metric.success) {
      pipeline.hIncrBy(METRICS_KEY, `op:${metric.operation}:errors`, 1);
    }
    pipeline.hIncrBy(METRICS_KEY, `col:${metric.collection}`, 1);
    pipeline.hIncrBy(METRICS_KEY, 'totalMs', metric.durationMs);
    pipeline.hSet(METRICS_KEY, 'updatedAt', new Date().toISOString());

    // Armazena duração para percentis
    pipeline.rPush(DURATIONS_KEY, metric.durationMs.toString());
    pipeline.lTrim(DURATIONS_KEY, -MAX_DURATION_SAMPLES, -1);

    await pipeline.exec();
  }

  async getMetrics(): Promise<AggregatedMetrics> {
    const [raw, durationsRaw] = await Promise.all([
      this.client.hGetAll(METRICS_KEY),
      this.client.lRange(DURATIONS_KEY, 0, -1),
    ]);

    const totalOps = parseInt(raw.totalOps ?? '0');
    const successOps = parseInt(raw.successOps ?? '0');
    const failedOps = parseInt(raw.failedOps ?? '0');
    const totalMs = parseInt(raw.totalMs ?? '0');
    const avgDurationMs = totalOps > 0 ? totalMs / totalOps : 0;

    const durations = durationsRaw.map(Number).sort((a: number, b: number) => a - b);
    const p = (pct: number) => {
      if (!durations.length) return 0;
      const idx = Math.ceil((pct / 100) * durations.length) - 1;
      return durations[Math.max(0, idx)];
    };

    const elapsedSec = (Date.now() - new Date(this.startedAt).getTime()) / 1000;
    const opsPerSecond = elapsedSec > 0 ? totalOps / elapsedSec : 0;

    // Agrega por operação
    const ops = ['insert', 'read', 'update', 'delete'];
    const byOperation: AggregatedMetrics['byOperation'] = {};
    for (const op of ops) {
      const count = parseInt(raw[`op:${op}:count`] ?? '0');
      const opMs = parseInt(raw[`op:${op}:totalMs`] ?? '0');
      const errors = parseInt(raw[`op:${op}:errors`] ?? '0');
      if (count > 0) byOperation[op] = { count, avgMs: opMs / count, errors };
    }

    // Agrega por collection
    const byCollection: Record<string, number> = {};
    for (const [key, val] of Object.entries(raw) as [string, string][]) {
      if (key.startsWith('col:')) {
        byCollection[key.replace('col:', '')] = parseInt(val);
      }
    }

    return {
      totalOps,
      successOps,
      failedOps,
      avgDurationMs: Math.round(avgDurationMs * 100) / 100,
      p50Ms: p(50),
      p95Ms: p(95),
      p99Ms: p(99),
      opsPerSecond: Math.round(opsPerSecond * 100) / 100,
      byOperation,
      byCollection,
      startedAt: this.startedAt,
      updatedAt: raw.updatedAt ?? new Date().toISOString(),
    };
  }

  async reset(): Promise<void> {
    await this.client.del([METRICS_KEY, DURATIONS_KEY]);
    this.startedAt = new Date().toISOString();
    console.log('[Redis] 🗑️  Métricas resetadas');
  }

  async disconnect(): Promise<void> {
    await this.client.disconnect();
    MetricsStore.instance = null;
  }
}
