import { ObjectId, ReadPreference } from 'mongodb';
import { BaseWorker } from './worker.base';

const rand = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
const SECONDARY = ReadPreference.SECONDARY_PREFERRED;

// Janela de tempo aleatória para $match nos aggregates — evita full collection scan
function dateRange(maxDaysBack = 30, windowDays = 3): { $gte: Date; $lt: Date } {
  const now     = Date.now();
  const maxBack = maxDaysBack * 24 * 3600 * 1000;
  const window  = windowDays  * 24 * 3600 * 1000;
  const from    = new Date(now - rand(window, maxBack));
  const to      = new Date(from.getTime() + window);
  return { $gte: from, $lt: to };
}

export class ReadWorker extends BaseWorker {
  name = 'ReadWorker';

  async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      const op = rand(0, 5);
      try {
        switch (op) {

          // ── find users por status — índice cobre, limit controla retorno
          case 0:
            await this.measure('read', 'users', () =>
              this.db
                .collection('users')
                .find({ status: 'active' }, { readPreference: SECONDARY })
                .limit(rand(10, 50))
                .toArray(),
            );
            break;

          // ── orders de um userId — índice userId cobre
          case 1: {
            const userId = new ObjectId();
            await this.measure('read', 'orders', () =>
              this.db
                .collection('orders')
                .find({ userId }, { readPreference: SECONDARY })
                .sort({ createdAt: -1 })
                .limit(20)
                .toArray(),
            );
            break;
          }

          // ── aggregate com $match por data — evita varredura total
          case 2:
            await this.measure('read', 'orders', () =>
              this.db
                .collection('orders')
                .aggregate(
                  [
                    { $match: { createdAt: dateRange(30, 3) } },
                    { $group: { _id: '$status', total: { $sum: '$total' }, count: { $sum: 1 } } },
                    { $sort: { total: -1 } },
                  ],
                  { readPreference: SECONDARY },
                )
                .toArray(),
            );
            break;

          // ── find products por categoria — índice cobre, limit controla retorno
          case 3:
            await this.measure('read', 'products', () =>
              this.db
                .collection('products')
                .find({ active: true }, { readPreference: SECONDARY })
                .limit(rand(20, 100))
                .toArray(),
            );
            break;

          // ── count events por tipo em janela de tempo — índice timestamp + type
          case 4:
            await this.measure('read', 'events', () =>
              this.db.collection('events').countDocuments(
                { type: 'login', timestamp: dateRange(7, 1) },
                { readPreference: SECONDARY },
              ),
            );
            break;

          // ── aggregate users por cidade com $match por data de criação
          case 5:
            await this.measure('read', 'users', () =>
              this.db
                .collection('users')
                .aggregate(
                  [
                    { $match: { createdAt: dateRange(60, 7) } },
                    { $group: { _id: '$address.city', count: { $sum: 1 } } },
                    { $sort: { count: -1 } },
                    { $limit: 10 },
                  ],
                  { readPreference: SECONDARY },
                )
                .toArray(),
            );
            break;
        }
      } catch (_) {
        // capturado no measure
      }

      await new Promise((r) => setTimeout(r, rand(10, 80)));
    }
  }
}
