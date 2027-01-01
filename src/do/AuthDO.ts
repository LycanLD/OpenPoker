import { DurableObject } from "cloudflare:workers";

const encoder = new TextEncoder();
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_FAILURES = 20;

function bytesToHex(bytes: Uint8Array): string {
  let output = "";
  for (const byte of bytes) output += byte.toString(16).padStart(2, "0");
  return output;
}

function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new Error("Invalid hex input.");
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function timingSafeEqual(a: string, b: string): boolean {
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (a.charCodeAt(index % a.length) || 0) ^ (b.charCodeAt(index % b.length) || 0);
  }
  return difference === 0;
}

function validateIterations(iterations: number): void {
  if (!Number.isInteger(iterations) || iterations < 10_000 || iterations > 100_000) {
    throw new Error("Password iteration count is out of range.");
  }
}

export class AuthDO extends DurableObject<Env> {
  private readonly failures = new Map<string, number[]>();

  async derivePassword(password: string, saltHex: string, iterations: number): Promise<string> {
    validateIterations(iterations);
    const salt = hexToBytes(saltHex);
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: "PBKDF2",
        salt,
        iterations,
        hash: "SHA-256",
      },
      key,
      256,
    );
    return bytesToHex(new Uint8Array(bits));
  }

  async verifyPassword(
    password: string,
    saltHex: string,
    iterations: number,
    expectedHex: string,
  ): Promise<boolean> {
    const derived = await this.derivePassword(password, saltHex, iterations);
    return timingSafeEqual(derived, expectedHex);
  }

  async checkLoginAllowed(key: string): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
    const now = Date.now();
    const recent = (this.failures.get(key) ?? []).filter((time) => now - time < RATE_WINDOW_MS);
    if (recent.length === 0) {
      this.failures.delete(key);
      return { allowed: true, retryAfterSeconds: 0 };
    }
    this.failures.set(key, recent);
    if (recent.length < RATE_MAX_FAILURES) return { allowed: true, retryAfterSeconds: 0 };
    const retryAfterMs = Math.max(0, (recent[0] ?? now) + RATE_WINDOW_MS - now);
    return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
  }

  async recordLoginFailure(key: string): Promise<void> {
    const now = Date.now();
    const recent = (this.failures.get(key) ?? []).filter((time) => now - time < RATE_WINDOW_MS);
    recent.push(now);
    this.failures.set(key, recent);
  }

  async clearLoginFailures(key: string): Promise<void> {
    this.failures.delete(key);
  }
}
