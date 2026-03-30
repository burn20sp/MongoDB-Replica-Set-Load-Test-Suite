import { MongoClient, MongoClientOptions, ReadPreference, Db } from 'mongodb';

export interface MongoConfig {
  uri: string;
  dbName: string;
  readConcern?: 'local' | 'available' | 'majority' | 'linearizable' | 'snapshot';
  writeConcern?: 'majority' | number;
  readPreference?: 'primary' | 'primaryPreferred' | 'secondary' | 'secondaryPreferred' | 'nearest';
}

export class MongoConnection {
  private static instance: MongoConnection | null = null;
  private client: MongoClient | null = null;

  private constructor(private readonly config: MongoConfig) {}

  static getInstance(config: MongoConfig): MongoConnection {
    if (!MongoConnection.instance) {
      MongoConnection.instance = new MongoConnection(config);
    }
    return MongoConnection.instance;
  }

  async connect(): Promise<void> {
    if (this.client) return;

    const options: MongoClientOptions = {
      // Replica set aware
      replicaSet: 'rs0',
      readPreference: new ReadPreference(this.config.readPreference ?? 'primaryPreferred'),
      readConcernLevel: this.config.readConcern ?? 'majority',
      writeConcern: {
        w: this.config.writeConcern ?? 'majority',
        j: true,
        wtimeoutMS: 5000,
      },

      // Timeouts
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 30000,
      connectTimeoutMS: 10000,

      // Pool
      maxPoolSize: 100,
      minPoolSize: 10,
      maxIdleTimeMS: 30000,

      // Retry logic (crucial para tolerar falhas de nó)
      retryWrites: true,
      retryReads: true,

      // Heartbeat para detectar falhas rapidamente
      heartbeatFrequencyMS: 2000,
      localThresholdMS: 15,
    };

    this.client = new MongoClient(this.config.uri, options);

    this.client.on('serverOpening', (e: { address: string }) =>
      console.log(`[Mongo] 🔌 Servidor conectado: ${e.address}`),
    );
    this.client.on('serverClosed', (e: { address: string }) =>
      console.log(`[Mongo] ❌ Servidor desconectado: ${e.address}`),
    );
    this.client.on('topologyChanged', (e: { newDescription: { type: string } }) =>
      console.log(`[Mongo] 🔄 Topologia alterada: ${JSON.stringify(e.newDescription.type)}`),
    );
    this.client.on('commandFailed', (e: { commandName: string; failure: string }) =>
      console.error(`[Mongo] ⚠️  Comando falhou: ${e.commandName} — ${e.failure}`),
    );

    await this.client.connect();
    console.log('[Mongo] ✅ Conectado ao replica set');
  }

  getDb(): Db {
    if (!this.client) throw new Error('MongoDB não conectado. Chame connect() primeiro.');
    return this.client.db(this.config.dbName);
  }

  getClient(): MongoClient {
    if (!this.client) throw new Error('MongoDB não conectado.');
    return this.client;
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.close();
      this.client = null;
      MongoConnection.instance = null;
      console.log('[Mongo] 🔒 Desconectado');
    }
  }
}
