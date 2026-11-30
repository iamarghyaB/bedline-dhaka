import { createHash, randomUUID, timingSafeEqual } from "node:crypto";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfter?: number,
  ) { super(message); }
}

export type Input = Record<string, unknown>;
export const sensitiveHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "CDN-Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export function invalid(message: string): never {
  throw new HttpError(400, "INVALID_INPUT", message);
}

export function allowed(input: Input, fields: string[]) {
  if (Object.keys(input).some((key) => !fields.includes(key))) invalid("Unexpected field.");
}

export function str(value: unknown, name: string, max = 128): string {
  if (typeof value !== "string" || !value.trim() || value.length > max) invalid("Invalid " + name + ".");
  return value.trim();
}

export function emailAddress(value: unknown): string {
  const email = str(value, "email", 254).toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) invalid("Enter a valid email address.");
  return email;
}

export function requireOrigin(request: Request) {
  const actual = request.headers.get("origin");
  const expected = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).origin : new URL(request.url).origin;
  if (actual === expected) return;
  // Next normalizes some development loopback URLs to "localhost". Preserve
  // strict same-host checks for browsers opening 127.0.0.1 or IPv6 directly.
  if (isLocalDemo() && !process.env.APP_ORIGIN && actual) {
    try {
      const origin = new URL(actual);
      if (["localhost","127.0.0.1","[::1]"].includes(origin.hostname) && origin.host === request.headers.get("host") && origin.protocol === new URL(request.url).protocol) return;
    } catch { /* The usual origin rejection handles malformed values. */ }
  }
  throw new HttpError(403, "ORIGIN_DENIED", "Open this page on the application domain and try again.");
}

export async function jsonInput(request: Request, limit = 12_288): Promise<Input> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) {
    throw new HttpError(415, "JSON_REQUIRED", "Send application/json.");
  }
  if (Number(request.headers.get("content-length")) > limit) throw new HttpError(413, "TOO_LARGE", "Request is too large.");
  const reader = request.body?.getReader();
  if (!reader) invalid("A JSON object is required.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new HttpError(413, "TOO_LARGE", "Request is too large.");
    }
    chunks.push(part.value);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { invalid("The JSON could not be read."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("A JSON object is required.");
  return value;
}

const quotas = {
  availability: [150, 60], staff: [300, 60], partner: [300, 60], partnerIngress: [1800, 60],
  auth: [35, 600], account: [10, 600], form: [40, 600], alerts: [8, 600],
  requests: [8, 600], recipient: [4, 600], verify: [40, 600], jobs: [12, 60],
} as const;
type Bucket = keyof typeof quotas;
const processCache = globalThis as typeof globalThis & { icuLimits?: Map<string, { count: number; until: number }> };
const counters = processCache.icuLimits ??= new Map();
const incrementScript = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return {n,redis.call('TTL',KEYS[1])}";

export function isLocalDemo() {
  return !process.env.VERCEL && process.env.VERCEL_ENV !== "production" && process.env.APP_MODE !== "live" &&
    (process.env.APP_MODE === "demo" || process.env.NODE_ENV !== "production");
}

export function clientIdentity(request: Request) {
  if (process.env.VERCEL) return request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() || "unknown-edge";
  return "local-gateway";
}

export async function rateLimit(bucket: Bucket, identity: string) {
  const [limit, window] = quotas[bucket];
  const hash = createHash("sha256").update(identity).digest("base64url");
  const key = ["icu", process.env.VERCEL_ENV || process.env.APP_MODE || "local", bucket, hash].join(":");
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  // Vercel Marketplace provisions the REST credentials under its KV names.
  // Select both values from the same integration.
  const [url, token] = upstashUrl && upstashToken
    ? [upstashUrl, upstashToken]
    : [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN];
  let count: number, remainingSeconds: number;
  if (url && token) {
    try {
      if (new URL(url).protocol !== "https:") throw new Error("transport");
      const response = await fetch(url, {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(["EVAL", incrementScript, "1", key, String(window)]),
        signal: AbortSignal.timeout(1800), cache: "no-store", redirect: "error",
      });
      if (!response.ok) throw new Error("store");
      const result = (await response.json()).result;
      if (!Array.isArray(result) || result.length !== 2 || !result.every(Number.isFinite)) throw new Error("store");
      [count, remainingSeconds] = result;
    } catch {
      throw new HttpError(503, "LIMITER_UNAVAILABLE", "This service is temporarily unavailable.", 30);
    }
  } else if (isLocalDemo()) {
    const now = Date.now();
    if (counters.size > 2048) for (const [k, v] of counters) if (v.until <= now) counters.delete(k);
    let entry = counters.get(key);
    if (!entry || entry.until <= now) {
      entry = { count: 0, until: now + window * 1000 };
      counters.set(key, entry);
    }
    count = ++entry.count;
    remainingSeconds = Math.ceil((entry.until - now) / 1000);
  } else {
    throw new HttpError(503, "LIMITER_UNAVAILABLE", "This service is temporarily unavailable.", 30);
  }
  if (count > limit) throw new HttpError(429, "RATE_LIMITED", "Please try again later.", Math.max(1, remainingSeconds));
}

export function bearer(request: Request): string {
  const match = /^Bearer ([^\s]{8,256})$/i.exec(request.headers.get("authorization") || "");
  if (!match) throw new HttpError(401, "UNAUTHORIZED", "A valid bearer credential is required.");
  return match[1];
}

export function matchingSecret(actual: string, expected: string | undefined) {
  if (!expected) return false;
  return timingSafeEqual(createHash("sha256").update(actual).digest(), createHash("sha256").update(expected).digest());
}

export async function endpoint(request: Request, run: () => Promise<unknown>): Promise<Response> {
  const requestId = randomUUID(), start = Date.now();
  const headers = new Headers({ ...sensitiveHeaders, "X-Request-Id": requestId });
  let status = 200;
  try {
    const result = await run();
    return Response.json({ ...(result ?? { ok: true }), requestId }, { headers });
  } catch (error) {
    const e = error as { status?: number; code?: string; message?: string; details?: unknown; retryAfter?: number };
    const known = typeof e?.status === "number" && e.status >= 400 && e.status <= 599 && typeof e.code === "string";
    status = known ? e.status! : 503;
    if (e?.retryAfter) headers.set("Retry-After", String(e.retryAfter));
    return Response.json({ error: { code: known ? e.code : "SERVICE_UNAVAILABLE", message: known ? e.message : "Service temporarily unavailable.", ...(known && e.details ? { details: e.details } : {}) }, requestId }, { status, headers });
  } finally {
    if (process.env.VERCEL || process.env.LOG_REQUESTS === "true") {
      console.info(JSON.stringify({ requestId, method: request.method, route: new URL(request.url).pathname.split("/").slice(0,5).join("/"), status, durationMs: Date.now() - start }));
    }
  }
}
