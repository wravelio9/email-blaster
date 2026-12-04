export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Global rate limiter shared across concurrent async workers.
 */
export class RateLimiter {
  private readonly intervalMs: number;
  private nextTime: number;

  constructor(perSecond: number) {
    this.intervalMs = perSecond > 0 ? 1000 / perSecond : 0;
    this.nextTime = performance.now();
  }

  async wait(signal?: AbortSignal): Promise<void> {
    if (this.intervalMs <= 0) return;

    const now = performance.now();
    if (this.nextTime < now) {
      this.nextTime = now;
    }
    const waitMs = this.nextTime - now;
    this.nextTime += this.intervalMs;

    if (waitMs > 0) {
      await sleep(waitMs, signal);
    }
  }
}
