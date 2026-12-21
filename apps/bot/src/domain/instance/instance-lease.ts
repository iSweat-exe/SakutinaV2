import { logger } from "@/shared/logger.ts";
import type { LeaseStore } from "./lease-store.ts";

export const LEASE_TTL_MS = 30_000;
export const LEASE_RENEW_MS = 10_000;
export const LEASE_RETRY_MS = 2_000;

type Options = Readonly<{ holder?: string; ttlMs?: number; renewMs?: number; retryMs?: number }>;

/**
 * Only one process at a time talks to Discord. A new instance waits until the previous one gives the lease back (at
 * shutdown) or stops renewing it (crash); an instance that finds its lease taken over must stop.
 */
export class InstanceLease {
  private readonly holder: string;
  private readonly ttlMs: number;
  private readonly renewMs: number;
  private readonly retryMs: number;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private released = false;
  private owned = false;

  constructor(
    private readonly store: LeaseStore,
    private readonly name: string,
    private readonly onLost: () => void,
    { holder = crypto.randomUUID(), ttlMs = LEASE_TTL_MS, renewMs = LEASE_RENEW_MS, retryMs = LEASE_RETRY_MS }: Options = {},
  ) {
    this.holder = holder;
    this.ttlMs = ttlMs;
    this.renewMs = renewMs;
    this.retryMs = retryMs;
  }

  /** Whether this instance is the one that may connect to Discord. */
  get held(): boolean {
    return this.owned;
  }

  /** Waits for the lease; `false` if `release` was called first. */
  async acquire(): Promise<boolean> {
    let announced = false;

    while (!this.released) {
      if (await this.attempt()) {
        // Released while the request was in flight: the lease just taken must not outlive this process.
        if (this.released) {
          await this.release();

          return false;
        }

        this.owned = true;
        this.heartbeat = setInterval(() => void this.renew(), this.renewMs);
        this.heartbeat.unref?.();

        return true;
      }

      if (!announced) {
        logger.info("Waiting for the previous bot instance to stop");
        announced = true;
      }

      await new Promise((resolve) => setTimeout(resolve, this.retryMs));
    }

    return false;
  }

  async release(): Promise<void> {
    this.released = true;
    this.owned = false;
    clearInterval(this.heartbeat);
    await this.store.release(this.name, this.holder).catch((error: unknown) => {
      // It expires on its own.
      logger.warn("Could not release the instance lease", { error: errorText(error) });
    });
  }

  private attempt(): Promise<boolean> {
    return this.store.acquire(this.name, this.holder, this.ttlMs).catch((error: unknown) => {
      logger.warn("Could not reach the instance lease", { error: errorText(error) });

      return false;
    });
  }

  private async renew(): Promise<void> {
    try {
      const held = await this.store.acquire(this.name, this.holder, this.ttlMs);

      if (!held && !this.released) {
        this.owned = false;
        clearInterval(this.heartbeat);
        logger.error("Instance lease taken over by another process");
        this.onLost();
      }
    } catch (error) {
      // A database outage is not a takeover: keep running and try again at the next beat.
      logger.warn("Could not renew the instance lease", { error: errorText(error) });
    }
  }
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));
