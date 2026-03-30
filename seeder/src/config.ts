export interface SeederConfig {
  mongoUri: string;
  mongoDb: string;
  redisHost: string;
  redisPort: number;
  batchSize: number;
  totalDocs: number;
  concurrency: number;
}

export function loadConfig(): SeederConfig {
  const required = ['MONGO_URI', 'MONGO_DB'];
  for (const key of required) {
    if (!process.env[key]) throw new Error(`Variável de ambiente obrigatória não definida: ${key}`);
  }
  return {
    mongoUri: process.env.MONGO_URI!,
    mongoDb: process.env.MONGO_DB!,
    redisHost: process.env.REDIS_HOST ?? 'localhost',
    redisPort: parseInt(process.env.REDIS_PORT ?? '6379'),
    batchSize: parseInt(process.env.BATCH_SIZE ?? '500'),
    totalDocs: parseInt(process.env.TOTAL_DOCS ?? '100000'),
    concurrency: parseInt(process.env.CONCURRENCY ?? '10'),
  };
}
