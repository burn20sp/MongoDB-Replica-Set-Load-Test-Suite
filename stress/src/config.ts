export interface StressConfig {
  mongoUri: string;
  mongoDb: string;
  redisHost: string;
  redisPort: number;
  readWorkers: number;
  writeWorkers: number;
  updateWorkers: number;
  durationSeconds: number;
  readConcern: 'local' | 'majority' | 'available';
  writeConcern: 'majority' | number;
}

export function loadConfig(): StressConfig {
  const required = ['MONGO_URI', 'MONGO_DB'];
  for (const key of required) {
    if (!process.env[key]) throw new Error(`Var obrigatória não definida: ${key}`);
  }

  const wc = process.env.WRITE_CONCERN ?? 'majority';
  return {
    mongoUri: process.env.MONGO_URI!,
    mongoDb: process.env.MONGO_DB!,
    redisHost: process.env.REDIS_HOST ?? 'localhost',
    redisPort: parseInt(process.env.REDIS_PORT ?? '6379'),
    readWorkers: parseInt(process.env.READ_WORKERS ?? '20'),
    writeWorkers: parseInt(process.env.WRITE_WORKERS ?? '10'),
    updateWorkers: parseInt(process.env.UPDATE_WORKERS ?? '10'),
    durationSeconds: parseInt(process.env.DURATION_SECONDS ?? '300'),
    readConcern: (process.env.READ_CONCERN ?? 'majority') as StressConfig['readConcern'],
    writeConcern: isNaN(Number(wc)) ? ('majority' as const) : parseInt(wc),
  };
}
