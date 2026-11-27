import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { DomainError, type Data } from "./types";
export function fail(
  status: number,
  code: string,
  message: string,
  details?: Data,
): never {
  throw new DomainError(status, code, message, details);
}
export function str(value: unknown, name: string, max = 128): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    fail(400, "INVALID_INPUT", "Invalid " + name + ".");
  return value.trim();
}
export function num(
  value: unknown,
  name: string,
  min = 0,
  max = 100000,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    fail(400, "INVALID_INPUT", "Invalid " + name + ".");
  return value;
}
export function date(value: unknown, name: string): number {
  const stamp = str(value, name, 48);
  if (
    !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/i.test(stamp) ||
    !Number.isFinite(Date.parse(stamp))
  )
    fail(
      400,
      "INVALID_TIMESTAMP",
      "A timestamp with a timezone is required for " + name + ".",
    );
  return Date.parse(stamp);
}
export const iso = (time = Date.now()) => new Date(time).toISOString();
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export function matches(value: string, verifier: string) {
  const a = Buffer.from(digest(value)),
    b = Buffer.from(verifier);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function fields(data: Data, allowed: string[]) {
  if (Object.keys(data).some((k) => !allowed.includes(k)))
    fail(400, "UNKNOWN_FIELD", "The payload contains unsupported fields.");
}
export function flag(value: unknown, name: string) {
  if (typeof value !== "boolean")
    fail(400, "INVALID_INPUT", "Invalid " + name + ".");
  return value;
}
