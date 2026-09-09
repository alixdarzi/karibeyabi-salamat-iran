import type {
  AuthRepository,
  RateLimiter,
  RequestContext,
  SecretProvider,
  SmsProvider,
} from '../contracts/providers.js';
import type { EntityId, IsoDateTime, User } from '../domain/model.js';
import { evaluateOtpAttempt } from '../domain/auth.js';
import { normalizeIranianMobile, OTP_POLICY } from '../domain/policy.js';
import { OperationalError } from './errors.js';

interface AuthDependencies {
  repository: AuthRepository;
  sms: SmsProvider;
  rateLimiter: RateLimiter;
  secrets: SecretProvider;
  newId: () => EntityId;
}

function addSeconds(value: IsoDateTime, seconds: number): IsoDateTime {
  return new Date(Date.parse(value) + seconds * 1000).toISOString();
}

async function requireRateLimit(
  rateLimiter: RateLimiter,
  input: Parameters<RateLimiter['consume']>[0],
): Promise<void> {
  const result = await rateLimiter.consume(input);
  if (!result.allowed) {
    throw new OperationalError(
      'rate_limited',
      'تعداد درخواست‌ها بیش از حد مجاز است.',
      result.retryAfterSeconds,
    );
  }
}

export async function requestLoginOtp(
  input: { mobile: string; context: RequestContext },
  dependencies: AuthDependencies,
): Promise<{ challengeId: EntityId; expiresAt: IsoDateTime; nextSendAt: IsoDateTime }> {
  const mobileE164 = normalizeIranianMobile(input.mobile);
  if (!mobileE164) throw new OperationalError('validation_error', 'شماره موبایل معتبر نیست.');

  const mobileHash = await dependencies.secrets.hashSecret(`mobile:${mobileE164}`);
  await requireRateLimit(dependencies.rateLimiter, {
    scope: 'otp_ip',
    keyHash: input.context.ipHash,
    limit: OTP_POLICY.maxRequestsPerIpPerHour,
    windowSeconds: 60 * 60,
  });
  await requireRateLimit(dependencies.rateLimiter, {
    scope: 'otp_mobile',
    keyHash: mobileHash,
    limit: OTP_POLICY.maxRequestsPerMobilePerHour,
    windowSeconds: 60 * 60,
  });

  const code = await dependencies.secrets.randomNumericCode(5);
  const challenge = {
    id: dependencies.newId(),
    mobileE164,
    codeHash: await dependencies.secrets.hashSecret(`otp:${code}`),
    createdAt: input.context.now,
    expiresAt: addSeconds(input.context.now, OTP_POLICY.ttlSeconds),
    nextSendAt: addSeconds(input.context.now, OTP_POLICY.resendCooldownSeconds),
    failedAttempts: 0,
  };
  await dependencies.repository.createOtpChallenge(challenge);
  try {
    await dependencies.sms.sendTemplate({
      toMobileE164: mobileE164,
      template: 'login_otp',
      variables: { code },
      idempotencyKey: challenge.id,
    });
  } catch {
    throw new OperationalError('provider_unavailable', 'ارسال پیامک موقتاً ممکن نیست.');
  }

  return {
    challengeId: challenge.id,
    expiresAt: challenge.expiresAt,
    nextSendAt: challenge.nextSendAt,
  };
}

export async function verifyLoginOtp(
  input: { challengeId: EntityId; code: string; now: IsoDateTime },
  dependencies: Pick<AuthDependencies, 'repository' | 'secrets' | 'newId'>,
): Promise<{ user: User; sessionToken: string; sessionExpiresAt: IsoDateTime }> {
  const challenge = await dependencies.repository.getOtpChallenge(input.challengeId);
  if (!challenge) throw new OperationalError('unauthorized', 'کد ورود معتبر نیست.');

  const decision = evaluateOtpAttempt(challenge, input.now);
  if (!decision.allowed) throw new OperationalError('unauthorized', 'کد ورود معتبر یا فعال نیست.');

  const matches = await dependencies.secrets.verifySecret(`otp:${input.code}`, challenge.codeHash);
  if (!matches) {
    await dependencies.repository.incrementOtpFailedAttempts(challenge.id);
    throw new OperationalError('unauthorized', 'کد ورود معتبر نیست.');
  }

  const consumed = await dependencies.repository.consumeOtpChallenge(challenge.id, input.now);
  if (!consumed) throw new OperationalError('conflict', 'این کد قبلاً استفاده شده است.');

  const user =
    (await dependencies.repository.findUserByMobile(challenge.mobileE164)) ??
    (await dependencies.repository.createUser(challenge.mobileE164));
  const sessionToken = await dependencies.secrets.randomOpaqueToken(32);
  const sessionExpiresAt = addSeconds(input.now, OTP_POLICY.sessionTtlSeconds);
  await dependencies.repository.createSession({
    id: dependencies.newId(),
    userId: user.id,
    tokenHash: await dependencies.secrets.hashSecret(`session:${sessionToken}`),
    expiresAt: sessionExpiresAt,
  });

  return { user, sessionToken, sessionExpiresAt };
}
