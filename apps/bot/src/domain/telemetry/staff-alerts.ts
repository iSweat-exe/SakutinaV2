import type { ErrorSource } from "./telemetry-store.ts";

export type StaffAlert =
  | Readonly<{ kind: "error"; source: ErrorSource; name: string; message: string; guildId: string | null; grouped: number }>
  | Readonly<{ kind: "database"; usedMb: number; limitMb: number }>;

/** Delivers an alert to the team; it never throws (the bot must not break on its own alarm). */
export type StaffNotifier = (alert: StaffAlert) => Promise<void>;

/** Supabase free plan. */
export const DATABASE_LIMIT_BYTES = 500 * 1_048_576;
const DATABASE_WARN_RATIO = 0.9;
const DATABASE_REPEAT_MS = 24 * 60 * 60_000;
const ERROR_REPEAT_MS = 30 * 60_000;
/** An error storm sends a handful of messages, not hundreds: past this many a window, the rest is only counted. */
const ERRORS_PER_WINDOW = 5;
const ERROR_WINDOW_MS = 10 * 60_000;

/**
 * Decides when the team is told. The same error is announced once per half hour (with how many came since), a burst of
 * different errors is capped, and a nearly full database is announced once a day. Delivery is injected once the Discord
 * client exists; before that, nothing is sent.
 */
export class StaffAlerts {
  private notifier: StaffNotifier | null = null;
  private readonly lastError = new Map<string, { at: number; hidden: number }>();
  private windowStart = 0;
  private sentInWindow = 0;
  private lastDatabaseAt = 0;

  constructor(private readonly now: () => Date = () => new Date()) {}

  attach(notifier: StaffNotifier): void {
    this.notifier = notifier;
  }

  error(source: ErrorSource, name: string, message: string, guildId: string | null): void {
    const at = this.now().getTime();
    const key = `${source}|${name}|${message}`;
    const previous = this.lastError.get(key);

    if (previous && at - previous.at < ERROR_REPEAT_MS) {
      previous.hidden += 1;

      return;
    }

    if (at - this.windowStart >= ERROR_WINDOW_MS) {
      this.windowStart = at;
      this.sentInWindow = 0;
    }

    if (this.sentInWindow >= ERRORS_PER_WINDOW) {
      return;
    }

    this.sentInWindow += 1;
    this.lastError.set(key, { at, hidden: 0 });
    this.prune(at);
    this.deliver({ kind: "error", source, name, message, guildId, grouped: previous?.hidden ?? 0 });
  }

  databaseSize(bytes: number): void {
    const at = this.now().getTime();

    if (bytes < DATABASE_LIMIT_BYTES * DATABASE_WARN_RATIO || at - this.lastDatabaseAt < DATABASE_REPEAT_MS) {
      return;
    }

    this.lastDatabaseAt = at;
    this.deliver({ kind: "database", usedMb: Math.round(bytes / 1_048_576), limitMb: Math.round(DATABASE_LIMIT_BYTES / 1_048_576) });
  }

  private prune(at: number): void {
    for (const [key, value] of this.lastError) {
      if (at - value.at >= ERROR_REPEAT_MS) {
        this.lastError.delete(key);
      }
    }
  }

  private deliver(alert: StaffAlert): void {
    void this.notifier?.(alert).catch(() => undefined);
  }
}
