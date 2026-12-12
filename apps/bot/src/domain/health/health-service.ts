/** How many recent commands the response-time figure covers. */
const COMMAND_SAMPLES = 200;

export type HealthSnapshot = Readonly<{
  status: "ok" | "degraded";
  environment: string;
  /** Running bot version (`apps/bot/package.json`) and deployed commit: what the developer page shows to tell what is live. */
  version: string | null;
  commit: string | null;
  uptimeSeconds: number;
  memoryMb: number;
  discord: Readonly<{
    connected: boolean;
    websocketPingMs: number | null;
  }>;
  /** Handling time of the latest commands: it rises well before players see "the application is not responding". */
  commands: Readonly<{ samples: number; p95Ms: number | null; refusedBusy: number }>;
}>;

export type HealthDependencies = Readonly<{
  environment: string;
  version?: string;
  commit?: string | null;
  isDiscordReady: () => boolean;
  discordPing: () => number;
}>;

export class HealthService {
  private readonly startedAt = Date.now();
  private readonly durations: number[] = [];
  private refusedBusy = 0;

  constructor(private readonly dependencies: HealthDependencies) {}

  /** Records how long a command took from its arrival to the end of its handler. */
  recordCommand(durationMs: number): void {
    this.durations.push(Math.max(0, Math.round(durationMs)));

    if (this.durations.length > COMMAND_SAMPLES) {
      this.durations.shift();
    }
  }

  /** A member was refused because too many of their commands were still running. */
  recordBusyRefusal(): void {
    this.refusedBusy++;
  }

  snapshot(now = Date.now()): HealthSnapshot {
    const connected = this.dependencies.isDiscordReady();
    const ping = this.dependencies.discordPing();

    return {
      status: connected ? "ok" : "degraded",
      environment: this.dependencies.environment,
      version: this.dependencies.version ?? null,
      commit: this.dependencies.commit ?? null,
      uptimeSeconds: Math.floor((now - this.startedAt) / 1_000),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      discord: {
        connected,
        websocketPingMs: Number.isFinite(ping) && ping >= 0 ? ping : null,
      },
      commands: { samples: this.durations.length, p95Ms: percentile(this.durations, 0.95), refusedBusy: this.refusedBusy },
    };
  }
}

function percentile(values: readonly number[], fraction: number): number | null {
  if (values.length === 0) {
    return null;
  }

  const sorted = [...values].sort((a, b) => a - b);

  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]!;
}
