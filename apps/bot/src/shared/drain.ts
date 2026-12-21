/** Refuses new work once closing, and tells when the work already running has ended. */
export class Drain {
  private running = 0;
  private closed = false;
  private idle: (() => void) | null = null;

  get closing(): boolean {
    return this.closed;
  }

  /** Returns the function to call when the work ends, or `null` once closing. */
  enter(): (() => void) | null {
    if (this.closed) {
      return null;
    }

    this.running++;
    let left = false;

    return () => {
      if (left) {
        return;
      }

      left = true;
      this.running--;

      if (this.running === 0) {
        this.idle?.();
      }
    };
  }

  /** Stops accepting work and waits for what is running, `timeoutMs` at most. */
  async close(timeoutMs: number): Promise<void> {
    this.closed = true;

    if (this.running === 0) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    await new Promise<void>((resolve) => {
      this.idle = resolve;
      timer = setTimeout(resolve, timeoutMs);
    });
    clearTimeout(timer);
  }
}
