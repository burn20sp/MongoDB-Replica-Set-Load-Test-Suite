import { MongoClient } from 'mongodb';

interface MemberStatus {
  host: string;
  stateStr: string;
  health: number;
  uptime: number;
  optimeDate?: Date;
  pingMs?: number;
}

export class ReplicaSetMonitor {
  private intervalId?: ReturnType<typeof setInterval>;
  private lastPrimary = '';

  constructor(
    private readonly client: MongoClient,
    private readonly intervalMs = 3000,
  ) {}

  start(): void {
    this.intervalId = setInterval(() => this.check(), this.intervalMs);
    console.log(`[RSMonitor] 👁️  Monitorando replica set a cada ${this.intervalMs / 1000}s`);
  }

  stop(): void {
    if (this.intervalId) clearInterval(this.intervalId);
  }

  private async check(): Promise<void> {
    try {
      const status = await this.client.db('admin').command({ replSetGetStatus: 1 });
      const members: MemberStatus[] = (status.members ?? []).map((m: any) => ({
        host:        m.name,
        stateStr:    m.stateStr,
        health:      m.health,
        uptime:      m.uptime,
        optimeDate:  m.optimeDate ? new Date(m.optimeDate) : undefined,
        pingMs:      m.pingMs,
      }));

      const primary   = members.find((m) => m.stateStr === 'PRIMARY');
      const unhealthy = members.filter((m) => m.health !== 1);

      if (primary && primary.host !== this.lastPrimary) {
        const msg = this.lastPrimary
          ? `\n[RSMonitor] 🔄 FAILOVER DETECTADO! Novo PRIMARY: ${primary.host} (era: ${this.lastPrimary})`
          : `[RSMonitor] 👑 PRIMARY: ${primary.host}`;
        console.log(msg);
        this.lastPrimary = primary.host;
      }

      if (!primary) {
        console.log(`\n[RSMonitor] ⚠️  SEM PRIMARY! Estados: ${members.map((m) => `${m.host}=${m.stateStr}`).join(', ')}`);
      }

      if (unhealthy.length > 0) {
        console.log(`\n[RSMonitor] 🔴 Nós com problemas: ${unhealthy.map((m) => `${m.host}(${m.stateStr})`).join(', ')}`);
      }

      const line = members
        .map((m) => {
          const icon = m.stateStr === 'PRIMARY' ? '👑' : m.stateStr === 'SECONDARY' ? '📗' : '❌';
          return `${icon} ${m.host.split(':')[0]}`;
        })
        .join(' | ');
      process.stdout.write(`\r[RSMonitor] ${line}   `);

    } catch {
      process.stdout.write(`\r[RSMonitor] ⏳ aguardando cluster...   `);
    }
  }

  async printDetailed(): Promise<void> {
    try {
      const admin = this.client.db('admin');
      const [status, hello] = await Promise.all([
        admin.command({ replSetGetStatus: 1 }),
        admin.command({ hello: 1 }),   // substitui isMaster (depreciado no Mongo 5+)
      ]);

      console.log('\n═══════════════════════════════════════════════');
      console.log('  REPLICA SET STATUS DETALHADO');
      console.log('═══════════════════════════════════════════════');
      console.log(`  Set name  : ${status.set}`);
      console.log(`  Primary   : ${hello.primary ?? 'NENHUM'}`);
      console.log(`  Hosts     : ${(hello.hosts ?? []).join(', ')}`);
      console.log(`  Connected : ${hello.me}`);
      console.log('\n  Membros:');

      // optime do primary para calcular lag real
      const primaryMember = (status.members ?? []).find((m: any) => m.stateStr === 'PRIMARY');
      const primaryOptimeSec: number = primaryMember?.optimeDate
        ? Math.floor(new Date(primaryMember.optimeDate).getTime() / 1000)
        : 0;

      for (const m of status.members ?? []) {
        let lag = '';
        if (m.stateStr === 'PRIMARY') {
          lag = 'lag=0s';
        } else if (m.optimeDate && primaryOptimeSec > 0) {
          const memberSec = Math.floor(new Date(m.optimeDate).getTime() / 1000);
          const diffSec   = Math.max(0, primaryOptimeSec - memberSec);
          lag = `lag=${diffSec}s`;
        } else {
          lag = 'lag=N/A';
        }
        console.log(`    [${m.stateStr.padEnd(10)}] ${m.name.padEnd(25)} health=${m.health} uptime=${m.uptime}s ${lag}`);
      }
      console.log('═══════════════════════════════════════════════\n');
    } catch (err: any) {
      console.log(`[RSMonitor] Não foi possível obter status detalhado: ${err.message}`);
    }
  }
}
