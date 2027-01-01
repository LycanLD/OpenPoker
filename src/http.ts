export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function jsonResponse(data: unknown, status = 200, headers?: HeadersInit): Response {
  const response = new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
  return response;
}

export function apiError(error: unknown): Response {
  if (error instanceof ApiError) {
    return jsonResponse(
      { error: { code: error.code, message: error.message } },
      error.status,
    );
  }
  console.error("Unhandled API error:", error);
  return jsonResponse(
    { error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." } },
    500,
  );
}

export async function readJson<T>(request: Request): Promise<T> {
  const contentLength = request.headers.get("Content-Length");
  if (contentLength && Number(contentLength) > 1_000_000) {
    throw new ApiError(413, "BODY_TOO_LARGE", "Request body is too large.");
  }
  try {
    return (await request.json()) as T;
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
}

export function getAllowedOrigins(env: Env): string[] {
  const raw = typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS : "*";
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function isOriginAllowed(origin: string, env: Env): boolean {
  const allowed = getAllowedOrigins(env);
  return allowed.includes("*") || allowed.includes(origin);
}

export function corsHeaders(request: Request, env: Env): Headers {
  const headers = new Headers();
  const origin = request.headers.get("Origin");
  headers.set("Vary", "Origin");
  if (origin && isOriginAllowed(origin, env)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

export function applyCors(request: Request, env: Env, response: Response): Response {
  const headers = new Headers(response.headers);
  const cors = corsHeaders(request, env);
  for (const [key, value] of cors.entries()) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function preflight(request: Request, env: Env): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request, env) });
}

export function assertCsrfSafe(request: Request, via: "cookie" | "bearer", env: Env): void {
  if (via !== "cookie") return;
  if (request.method === "GET" || request.method === "HEAD" || request.method === "OPTIONS") return;
  const origin = request.headers.get("Origin");
  if (!origin) return;
  const ownOrigin = new URL(request.url).origin;
  if (origin === ownOrigin) return;
  const explicit = getAllowedOrigins(env).filter((candidate) => candidate !== "*");
  if (explicit.includes(origin)) return;
  throw new ApiError(403, "CSRF_ORIGIN", "Cross-origin cookie requests are not allowed.");
}

export function isValidUsername(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{3,20}$/.test(value);
}

export function isValidDisplayName(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length >= 1 && trimmed.length <= 24 && !/[\u0000-\u001f\u007f]/.test(trimmed);
}

export function isValidPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 128;
}

export function parsePositiveInt(value: unknown, fieldName: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new ApiError(400, "INVALID_INPUT", `${fieldName} must be a positive integer.`);
  }
  return value;
}

export function parseBoundedInt(
  value: unknown,
  fieldName: string,
  min: number,
  max: number,
): number {
  const parsed = parsePositiveInt(value, fieldName);
  if (parsed < min || parsed > max) {
    throw new ApiError(400, "INVALID_INPUT", `${fieldName} must be between ${min} and ${max}.`);
  }
  return parsed;
}
