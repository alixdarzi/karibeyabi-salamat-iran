import type { SessionPrincipalRepository } from '../contracts/providers.js';
import { SESSION_COOKIE_NAME, sessionIsActive } from '../domain/auth.js';
import type { AuthenticatedPrincipal } from '../domain/access-control.js';
import type { User } from '../domain/model.js';
import { OperationalError } from './errors.js';

export interface SessionTokenHasher {
  hashSessionToken(token: string): Promise<string>;
}

export interface ResolvedSessionIdentity {
  principal: AuthenticatedPrincipal;
  user: User;
  sessionId: string;
}

export function readSessionToken(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const name = part.slice(0, separator).trim();
    if (name !== SESSION_COOKIE_NAME) continue;
    const encoded = part.slice(separator + 1).trim();
    if (!encoded) return null;
    try {
      const token = decodeURIComponent(encoded);
      return token.length <= 1024 ? token : null;
    } catch {
      return null;
    }
  }
  return null;
}

export async function resolveSessionIdentity(
  input: { token: string | null; now: string },
  dependencies: { repository: SessionPrincipalRepository; hasher: SessionTokenHasher },
): Promise<ResolvedSessionIdentity> {
  if (!input.token) throw new OperationalError('unauthorized', 'برای ادامه وارد حساب شوید.');
  const tokenHash = await dependencies.hasher.hashSessionToken(input.token);
  const record = await dependencies.repository.findBySessionTokenHash(tokenHash);
  if (!record || !sessionIsActive(record.session, input.now)) {
    throw new OperationalError('unauthorized', 'نشست معتبر یا فعال نیست.');
  }
  return {
    principal: {
      userId: record.user.id,
      accountStatus: record.user.status,
      accountRoles: [...record.user.accountRoles],
      staffRoles: [...record.staffRoles],
      organizationMemberships: record.organizationMemberships.map((membership) => ({ ...membership })),
    },
    user: record.user,
    sessionId: record.session.id,
  };
}
