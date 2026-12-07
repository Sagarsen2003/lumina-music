interface CacheEntry<V> {
  value: V;
  createdAt: number;
  expiresAt: number;
  staleUntil: number;
}

/**
 * High-speed O(1) in-memory LRU cache with optional stale-while-revalidate support.
 */
export class TtlLruCache<K, V> {
  private readonly store = new Map<K, CacheEntry<V>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private readonly staleGraceMs: number;

  constructor(options: {
    maxEntries: number;
    defaultTtlMs: number;
    staleGraceMs?: number;
  }) {
    this.maxEntries = options.maxEntries;
    this.defaultTtlMs = options.defaultTtlMs;
    this.staleGraceMs = options.staleGraceMs ?? 0;
  }

  get(key: K): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    const now = Date.now();
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return undefined;
    }
    // Promote to MRU
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value;
  }

  getWithStale(key: K): { value: V; isStale: boolean } | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    const now = Date.now();
    if (entry.staleUntil <= now) {
      this.store.delete(key);
      return undefined;
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return {
      value: entry.value,
      isStale: entry.expiresAt <= now,
    };
  }

  set(key: K, value: V, customTtlMs?: number): void {
    const now = Date.now();
    const ttl = customTtlMs ?? this.defaultTtlMs;
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value;
      if (oldest !== undefined) {
        this.store.delete(oldest);
      }
    }
    this.store.set(key, {
      value,
      createdAt: now,
      expiresAt: now + ttl,
      staleUntil: now + ttl + this.staleGraceMs,
    });
  }

  delete(key: K): void {
    this.store.delete(key);
  }
}
