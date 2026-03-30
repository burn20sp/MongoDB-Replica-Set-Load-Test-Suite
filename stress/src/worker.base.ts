import { Db } from 'mongodb';
import { MetricsStore } from '../../shared/src/metrics';
import { OperationMetric } from '../../shared/src/types';

export interface IWorker {
  name: string;
  run(signal: AbortSignal): Promise<void>;
}

export abstract class BaseWorker implements IWorker {
  abstract name: string;

  constructor(
    protected readonly db: Db,
    protected readonly metrics: MetricsStore,
  ) {}

  protected async measure<T>(
    operation: OperationMetric['operation'],
    collection: string,
    fn: () => Promise<T>,
  ): Promise<T | null> {
    const t0 = Date.now();
    try {
      const result = await fn();
      await this.metrics.record({
        operation,
        collection,
        durationMs: Date.now() - t0,
        success: true,
        timestamp: new Date(),
      });
      return result;
    } catch (err: any) {
      await this.metrics.record({
        operation,
        collection,
        durationMs: Date.now() - t0,
        success: false,
        error: err.message,
        timestamp: new Date(),
      });
      // Log resumido — não interrompe o worker
      const isRetryable = err.code === 91 || err.code === 189 || err.message?.includes('not primary');
      if (!isRetryable) {
        console.error(`[${this.name}] ⚠️  ${operation}/${collection}: ${err.message}`);
      }
      return null;
    }
  }

  abstract run(signal: AbortSignal): Promise<void>;
}
