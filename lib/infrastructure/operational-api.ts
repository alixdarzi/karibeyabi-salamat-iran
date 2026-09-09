import { env } from 'cloudflare:workers';
import type { ApiError, ApiSuccess } from '../contracts/api-v1.js';
import type { AuthenticatedPrincipal } from '../domain/access-control.js';
import type { User } from '../domain/model.js';
import { OperationalError } from '../application/errors.js';
import { readSessionToken, resolveSessionIdentity } from '../application/session-principal-service.js';
import { ensureApplicationPersistence } from './d1-application-store.js';
import { D1SessionPrincipalStore } from './d1-session-principal-store.js';

const noStoreHeaders = { 'Cache-Control': 'private, no-store, max-age=0' } as const;

async function hashSessionToken(token: string): Promise<string> {
  const bytes = new TextEncoder().encode(`session:${token}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

export interface OperationalRequestIdentity {
  database: D1Database;
  principal: AuthenticatedPrincipal;
  user: User;
  sessionId: string;
}

export async function requireOperationalIdentity(request: Request): Promise<OperationalRequestIdentity> {
  const database = (env as unknown as { DB?: D1Database }).DB;
  if (!database) throw new OperationalError('provider_unavailable', 'سرویس حساب موقتاً در دسترس نیست.');
  await ensureApplicationPersistence(database);
  const identity = await resolveSessionIdentity({
    token: readSessionToken(request.headers.get('cookie')),
    now: new Date().toISOString(),
  }, {
    repository: new D1SessionPrincipalStore(database),
    hasher: { hashSessionToken },
  });
  return { database, ...identity };
}

export function operationalSuccess<T>(data: T, status = 200): Response {
  const body: ApiSuccess<T> = { data };
  return Response.json(body, { status, headers: noStoreHeaders });
}

function errorStatus(error: OperationalError): number {
  if (error.code === 'validation_error' || error.code === 'file_rejected') return 400;
  if (error.code === 'unauthorized') return 401;
  if (error.code === 'forbidden') return 403;
  if (error.code === 'not_found') return 404;
  if (error.code === 'conflict') return 409;
  if (error.code === 'rate_limited') return 429;
  return 503;
}

export function operationalFailure(error: unknown): Response {
  const requestId = crypto.randomUUID();
  const operational = error instanceof OperationalError
    ? error
    : new OperationalError('provider_unavailable', 'سرویس موقتاً در دسترس نیست.');
  const body: ApiError = {
    error: {
      code: operational.code,
      message: operational.message,
      requestId,
      ...(operational.retryAfterSeconds ? { retryAfterSeconds: operational.retryAfterSeconds } : {}),
    },
  };
  const headers: Record<string, string> = { ...noStoreHeaders };
  if (operational.code === 'unauthorized') headers['WWW-Authenticate'] = 'Session';
  if (operational.retryAfterSeconds) headers['Retry-After'] = String(operational.retryAfterSeconds);
  return Response.json(body, { status: errorStatus(operational), headers });
}

export async function readOperationalJson<T>(request: Request, maxBytes = 4096): Promise<T> {
  const length = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(length) && length > maxBytes) {
    throw new OperationalError('validation_error', 'بدنه درخواست بیش از حد مجاز است.');
  }
  try {
    const value = await request.json() as T;
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid body');
    return value;
  } catch {
    throw new OperationalError('validation_error', 'بدنه درخواست معتبر نیست.');
  }
}
