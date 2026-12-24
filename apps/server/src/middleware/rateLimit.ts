import { steadyNow } from '../services/steadyClock';

/** Balde de fichas: permite rajadas até `capacity` e repõe `refillPerSecond` continuamente. */
export class TokenBucket {
  private tokens: number;
  private updatedAt = steadyNow();

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
  ) {
    this.tokens = capacity;
  }

  take(): boolean {
    const now = steadyNow();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.updatedAt) / 1000) * this.refillPerSecond);
    this.updatedAt = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }

  get isFull(): boolean {
    return this.tokens + ((steadyNow() - this.updatedAt) / 1000) * this.refillPerSecond >= this.capacity;
  }
}

/** Um balde por chave (endereço IP), descartado quando volta a encher. */
export class KeyedRateLimiter {
  private readonly buckets = new Map<string, TokenBucket>();

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
  ) {}

  take(key: string): boolean {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = new TokenBucket(this.capacity, this.refillPerSecond);
      this.buckets.set(key, bucket);
    }
    return bucket.take();
  }

  sweep(): void {
    for (const [key, bucket] of this.buckets) if (bucket.isFull) this.buckets.delete(key);
  }
}
