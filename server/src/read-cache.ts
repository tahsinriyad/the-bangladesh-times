// In-process TTL cache for expensive public reads (2026-12-08
// phase 2, quota-burn root cause).
//
// D1's free tier meters ROWS READ per day (5M). A count(*) over the
// articles/translations tables, a group-by over every story, or
// re-reading every published original on every homepage poll scans
// thousands of rows per visitor — ~100-250 such hits exhausted the
// daily quota on 2026-12-07. These results change at most every
// 15-minute refresh, so caching them for minutes inside a warm
// serverless instance is free correctness-wise (totals may lag a
// refresh by the TTL; headlines themselves are never cached here)
// and removes the scan from the poll path entirely. Single-flight:
// concurrent callers share one in-flight query instead of stampeding
// the database when an entry expires. Errors are never cached.

type Entry = { expiresAt: number; value?: unknown; pending?: Promise<unknown> };

const entries = new Map<string, Entry>();
const MAX_ENTRIES = 512;
let hits = 0;
let misses = 0;

export async function cachedRead<T>(
  key: string,
  ttlMs: number,
  load: () => Promise<T>,
): Promise<T> {
  const now = Date.now();
  const existing = entries.get(key);
  if (existing && existing.expiresAt > now) {
    hits += 1;
    if (existing.pending) return existing.pending as Promise<T>;
    return existing.value as T;
  }
  misses += 1;
  const pending = (async () => {
    try {
      const value = await load();
      entries.set(key, { expiresAt: Date.now() + ttlMs, value });
      return value;
    } catch (err) {
      entries.delete(key);
      throw err;
    }
  })();
  if (entries.size >= MAX_ENTRIES) {
    // Drop expired entries first; if still full, clear (bounded memory
    // beats a perfect cache — keys are section/query shaped).
    for (const [k, e] of entries) if (e.expiresAt <= now) entries.delete(k);
    if (entries.size >= MAX_ENTRIES) entries.clear();
  }
  entries.set(key, { expiresAt: now + ttlMs, pending });
  return pending;
}

export function clearReadCache(): void {
  entries.clear();
  hits = 0;
  misses = 0;
}

export function readCacheStats(): { size: number; hits: number; misses: number } {
  return { size: entries.size, hits, misses };
}
