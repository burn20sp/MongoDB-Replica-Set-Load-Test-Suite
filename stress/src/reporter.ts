import { MetricsStore } from '../../shared/src/metrics';

function bar(value: number, max: number, width = 20): string {
  const filled = max > 0 ? Math.round((value / max) * width) : 0;
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function fmtMs(ms: number): string {
  if (ms < 1) return '<1ms';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function fmtNum(n: number): string {
  return n.toLocaleString('pt-BR');
}

export class LiveReporter {
  private intervalId?: ReturnType<typeof setInterval>;
  private snapshotOps = 0;
  private lastSnapshotAt = Date.now();

  constructor(
    private readonly metrics: MetricsStore,
    private readonly intervalMs = 5000,
  ) {}

  start(): void {
    this.intervalId = setInterval(() => this.print(), this.intervalMs);
    console.log(`\n[Reporter] 📊 Dashboard ativo — atualização a cada ${this.intervalMs / 1000}s\n`);
  }

  stop(): void {
    if (this.intervalId) clearInterval(this.intervalId);
  }

  private async print(): Promise<void> {
    const m = await this.metrics.getMetrics();
    const now = Date.now();
    const windowSec = (now - this.lastSnapshotAt) / 1000;
    const windowOps = m.totalOps - this.snapshotOps;
    const instantOps = windowSec > 0 ? (windowOps / windowSec).toFixed(1) : '0';

    this.snapshotOps = m.totalOps;
    this.lastSnapshotAt = now;

    const errRate =
      m.totalOps > 0 ? ((m.failedOps / m.totalOps) * 100).toFixed(2) : '0.00';

    const lines = [
      '',
      '┌─────────────────────────────────────────────────────────┐',
      `│  🔥 STRESS TEST — ${new Date().toLocaleTimeString('pt-BR')}                          │`,
      '├─────────────────────────────────────────────────────────┤',
      `│  Total ops    : ${fmtNum(m.totalOps).padEnd(12)} Sucesso  : ${fmtNum(m.successOps).padEnd(10)} │`,
      `│  Falhas       : ${fmtNum(m.failedOps).padEnd(12)} Taxa err : ${errRate.padStart(6)}%        │`,
      `│  OPS/s global : ${m.opsPerSecond.toString().padEnd(12)} OPS/s now: ${instantOps.padEnd(10)} │`,
      '├─────────────────────────────────────────────────────────┤',
      `│  Latência     avg=${fmtMs(m.avgDurationMs).padEnd(8)} p50=${fmtMs(m.p50Ms).padEnd(8)} p95=${fmtMs(m.p95Ms).padEnd(8)} p99=${fmtMs(m.p99Ms)} │`,
      '├─────────────────────────────────────────────────────────┤',
      '│  Por operação:                                          │',
    ];

    const maxOps = Math.max(...Object.values(m.byOperation).map((o) => o.count), 1);
    for (const [op, stats] of Object.entries(m.byOperation)) {
      const b = bar(stats.count, maxOps, 14);
      lines.push(
        `│    ${op.padEnd(8)} ${b}  ${fmtNum(stats.count).padStart(7)}  avg=${fmtMs(stats.avgMs).padEnd(7)} err=${stats.errors} │`,
      );
    }

    lines.push('├─────────────────────────────────────────────────────────┤');
    lines.push('│  Por collection:                                        │');
    for (const [col, count] of Object.entries(m.byCollection)) {
      lines.push(`│    ${col.padEnd(12)} ${fmtNum(count).padStart(10)} ops                          │`);
    }
    lines.push('└─────────────────────────────────────────────────────────┘');

    console.log(lines.join('\n'));
  }
}
