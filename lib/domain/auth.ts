import type { IsoDateTime } from './model.js';
import { OTP_POLICY } from './policy.js';

export interface OtpAttemptState {
  expiresAt: IsoDateTime;
  failedAttempts: number;
  consumedAt?: IsoDateTime;
}

export type OtpAttemptDecision =
  | { allowed: true }
  | { allowed: false; reason: 'consumed' | 'expired' | 'too_many_attempts' };

export function evaluateOtpAttempt(state: OtpAttemptState, now: IsoDateTime): OtpAttemptDecision {
  if (state.consumedAt) return { allowed: false, reason: 'consumed' };
  if (Date.parse(state.expiresAt) <= Date.parse(now)) return { allowed: false, reason: 'expired' };
  if (state.failedAttempts >= OTP_POLICY.maxVerificationAttempts) {
    return { allowed: false, reason: 'too_many_attempts' };
  }
  return { allowed: true };
}

export function sessionIsActive(
  session: { expiresAt: IsoDateTime; revokedAt?: IsoDateTime },
  now: IsoDateTime,
): boolean {
  return !session.revokedAt && Date.parse(session.expiresAt) > Date.parse(now);
}

export const SESSION_COOKIE_NAME = '__Host-health_session';

export function createSessionCookie(token: string, maxAgeSeconds = OTP_POLICY.sessionTtlSeconds): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
