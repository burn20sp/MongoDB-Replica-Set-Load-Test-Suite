import { ObjectId } from 'mongodb';
import { BaseWorker } from './worker.base';

const rand = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = <T>(arr: readonly T[]): T => arr[rand(0, arr.length - 1)];

const USER_STATUSES  = ['active', 'inactive', 'suspended'] as const;
const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'] as const;

// Retorna um filtro por faixa de _id para limitar o escopo do updateMany.
// ObjectId embute timestamp nos primeiros 4 bytes — usamos isso para
// gerar uma janela de tempo aleatória de ~30 minutos dentro dos últimos 7 dias,
// garantindo que cada chamada toque apenas uma fração da coleção.
function scopedIdRange(): { _id: { $gte: ObjectId; $lt: ObjectId } } {
  const nowSec    = Math.floor(Date.now() / 1000);
  const maxOffset = 7 * 24 * 3600;   // janela de busca: 7 dias atrás
  const windowSec = 30 * 60;         // tamanho da janela: 30 min

  const fromSec = nowSec - rand(windowSec, maxOffset);
  const toSec   = fromSec + windowSec;

  return {
    _id: {
      $gte: ObjectId.createFromTime(fromSec),
      $lt:  ObjectId.createFromTime(toSec),
    },
  };
}

export class UpdateWorker extends BaseWorker {
  name = 'UpdateWorker';

  async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      const op = rand(0, 5);
      try {
        switch (op) {

          // ── updateMany users — escopo por faixa de _id + status
          case 0:
            await this.measure('update', 'users', () =>
              this.db.collection('users').updateMany(
                { ...scopedIdRange(), status: pick(USER_STATUSES) },
                { $set: { status: pick(USER_STATUSES), updatedAt: new Date() } },
              ),
            );
            break;

          // ── findOneAndUpdate — ponto único, sem scan
          case 1:
            await this.measure('update', 'users', () =>
              this.db.collection('users').findOneAndUpdate(
                scopedIdRange(),
                {
                  $inc: { balance: rand(-500, 500) },
                  $set: { updatedAt: new Date() },
                },
                { sort: { _id: -1 } },
              ),
            );
            break;

          // ── updateMany orders — escopo por faixa de _id + status
          case 2:
            await this.measure('update', 'orders', () =>
              this.db.collection('orders').updateMany(
                { ...scopedIdRange(), status: 'pending' },
                {
                  $set: {
                    status: pick(['processing', 'cancelled'] as const),
                    updatedAt: new Date(),
                  },
                },
              ),
            );
            break;

          // ── updateOne produto — atômico, índice ativo+stock já filtra bem
          case 3:
            await this.measure('update', 'products', () =>
              this.db.collection('products').updateOne(
                { active: true, stock: { $gt: 0 } },
                {
                  $inc: { stock: -rand(1, 5) },
                  $set: { updatedAt: new Date() },
                },
              ),
            );
            break;

          // ── upsert pontual por email — sem scan
          case 4: {
            const email = `upsert_${Date.now()}_${rand(1, 9999)}@test.dev`;
            await this.measure('update', 'users', () =>
              this.db.collection('users').updateOne(
                { email },
                {
                  $set: { email, name: 'Upsert User', status: 'active', updatedAt: new Date() },
                  $setOnInsert: {
                    _id: new ObjectId(),
                    balance: 0,
                    age: 30,
                    address: { street: '', city: '', state: '', zip: '', country: 'BR' },
                    tags: [],
                    metadata: {},
                    createdAt: new Date(),
                  },
                },
                { upsert: true },
              ),
            );
            break;
          }

          // ── bulkWrite orders — escopo por faixa de _id em cada operação
          case 5:
            await this.measure('update', 'orders', () =>
              this.db.collection('orders').bulkWrite([
                {
                  updateMany: {
                    filter: { ...scopedIdRange(), status: 'shipped' },
                    update: { $set: { status: 'delivered', updatedAt: new Date() } },
                  },
                },
                {
                  updateMany: {
                    filter: { ...scopedIdRange(), status: 'processing' },
                    update: { $set: { status: 'shipped', updatedAt: new Date() } },
                  },
                },
              ]),
            );
            break;
        }
      } catch (_) {
        // capturado no measure
      }

      await new Promise((r) => setTimeout(r, rand(50, 200)));
    }
  }
}
