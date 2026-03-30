import { ObjectId } from 'mongodb';
import { BaseWorker } from './worker.base';
import { makeUser, makeOrder, makeEvent, makeProduct } from '../../shared/src/faker';

const rand = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

export class WriteWorker extends BaseWorker {
  name = 'WriteWorker';

  async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      const op = rand(0, 3);
      try {
        switch (op) {
          // ── Insere novo usuário
          case 0:
            await this.measure('insert', 'users', () =>
              this.db.collection('users').insertOne({
                ...makeUser(),
                _id: new ObjectId(),
              }),
            );
            break;

          // ── Insere produto
          case 1:
            await this.measure('insert', 'products', () =>
              this.db.collection('products').insertOne({
                ...makeProduct(),
                _id: new ObjectId(),
              }),
            );
            break;

          // ── Insere order com userId aleatório
          case 2: {
            const userId = new ObjectId();
            const productIds = Array.from({ length: 5 }, () => new ObjectId());
            await this.measure('insert', 'orders', () =>
              this.db.collection('orders').insertOne({
                ...makeOrder(userId, productIds),
                _id: new ObjectId(),
              }),
            );
            break;
          }

          // ── Insere evento
          case 3: {
            const userId = new ObjectId();
            await this.measure('insert', 'events', () =>
              this.db.collection('events').insertOne({
                ...makeEvent(userId),
                _id: new ObjectId(),
              }),
            );
            break;
          }
        }
      } catch (_) {
        // capturado no measure
      }

      await new Promise((r) => setTimeout(r, rand(10, 80)));
    }
  }
}
