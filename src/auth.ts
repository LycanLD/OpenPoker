import type { SessionRow, UserRow } from "./db";
import { envInt } from "./db";

export const SESSION_COOKIE = "openpoker_session";

export type AuthVia = "cookie" | "bearer";

export type AuthContext = {
  user: UserRow;
  tokenHash: string;
  via: AuthVia;
};

const encoder = new TextEncoder();

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function bytesToHex(bytes: Uint8Array): string {
  let output = "";
  for (const byte of bytes) output += byte.toString(16).padStart(2, "0");
  return output;
}

export function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

export function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return bytesToHex(new Uint8Array(digest));
}

function parseCookies(request: Request): Map<string, string> {
  const cookies = new Map<string, string>();
  const header = request.headers.get("Cookie");
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key) cookies.set(key, decodeURIComponent(value));
  }
  return cookies;
}

export function extractToken(request: Request): { token: string; via: AuthVia } | null {
  const authorization = request.headers.get("Authorization");
  if (authorization) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
    if (match?.[1]) return { token: match[1].trim(), via: "bearer" };
  }
  const cookie = parseCookies(request).get(SESSION_COOKIE);
  if (cookie) return { token: cookie, via: "cookie" };
  return null;
}

export function isSecureRequest(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get("CF-Connecting-IP") ??
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
    "unknown"
  );
}

export async function createSession(
  env: Env,
  userId: string,
  now = Date.now(),
): Promise<{ token: string; tokenHash: string; expiresAt: number; maxAgeSeconds: number }> {
  const ttlDays = Math.max(1, Math.min(365, envInt(env, "SESSION_TTL_DAYS", 30)));
  const maxAgeSeconds = ttlDays * 24 * 60 * 60;
  const expiresAt = now + maxAgeSeconds * 1000;
  const token = randomToken(32);
  const tokenHash = await hashToken(token);
  await env.DB.prepare(
    `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(tokenHash, userId, now, expiresAt, now)
    .run();
  return { token, tokenHash, expiresAt, maxAgeSeconds };
}

export function setSessionCookie(
  response: Response,
  token: string,
  request: Request,
  maxAgeSeconds: number,
): void {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureRequest(request)) parts.push("Secure");
  response.headers.append("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(response: Response, request: Request): void {
  const parts = [
    `${SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0",
  ];
  if (isSecureRequest(request)) parts.push("Secure");
  response.headers.append("Set-Cookie", parts.join("; "));
}

export async function authenticate(request: Request, env: Env): Promise<AuthContext | null> {
  const extracted = extractToken(request);
  if (!extracted) return null;
  const tokenHash = await hashToken(extracted.token);
  const now = Date.now();
  const row = await env.DB.prepare(
    `SELECT u.id, u.username, u.display_name, u.avatar_url, u.password_hash, u.password_salt,
      u.password_iterations, u.role, u.created_at, u.updated_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?`,
  )
    .bind(tokenHash, now)
    .first<UserRow>();
  if (!row) return null;
  return { user: row, tokenHash, via: extracted.via };
}

export async function revokeSession(env: Env, tokenHash: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
}

export async function revokeToken(env: Env, token: string): Promise<void> {
  await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`)
    .bind(await hashToken(token))
    .run();
}

export type { SessionRow };
