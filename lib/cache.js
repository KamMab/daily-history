/**
 * Shared cache for generated days.
 *
 * With Upstash configured, every date is generated once for ALL visitors and
 * then served from Redis forever — that's what keeps the API bill near zero
 * and makes the site fast.
 *
 * Without it, this falls back to an in-process Map. That still works, but
 * serverless instances are short-lived, so the cache empties often and you
 * pay for more generations. Set the two env vars before you get real traffic.
 */

const URL = process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const useRedis = Boolean(URL && TOKEN);

const memory = new Map();

async function redis(command) {
  const res = await fetch(URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`redis ${res.status}`);
  return res.json();
}

export async function cacheGet(key) {
  if (!useRedis) return memory.get(key) ?? null;
  try {
    const { result } = await redis(["GET", key]);
    return result ? JSON.parse(result) : null;
  } catch {
    return null;
  }
}

export async function cacheSet(key, value) {
  if (!useRedis) {
    memory.set(key, value);
    return;
  }
  try {
    // No TTL: a historical day doesn't change. Bump CACHE_VERSION to invalidate.
    await redis(["SET", key, JSON.stringify(value)]);
  } catch {
    /* cache is best-effort — never fail a request over it */
  }
}

/**
 * Crude per-IP limiter. Good enough to stop one bored visitor from
 * refreshing random dates and running up your bill. For anything
 * serious, use @upstash/ratelimit.
 */
const hits = new Map();

export function rateLimit(ip, max = 40, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length <= max;
}
