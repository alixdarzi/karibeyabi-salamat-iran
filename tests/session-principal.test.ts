import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import test from 'node:test';
import { JOB_SCHEMA_STATEMENTS } from '../db/schema.js';
import { OperationalError } from '../lib/application/errors.js';
import { readSessionToken, resolveSessionIdentity } from '../lib/application/session-principal-service.js';
import type { SessionPrincipalRecord, SessionPrincipalRepository } from '../lib/contracts/providers.js';
import { ensureApplicationPersistence } from '../lib/infrastructure/d1-application-store.js';
import { D1SessionPrincipalStore } from '../lib/infrastructure/d1-session-principal-store.js';

class SqlitePreparedStatement {
  constructor(
    private readonly sqlite: DatabaseSync,
    private readonly sql: string,
    private readonly values: SQLInputValue[] = [],
  ) {}

  bind(...values: SQLInputValue[]): SqlitePreparedStatement {
    return new SqlitePreparedStatement(this.sqlite, this.sql, values);
  }

  async first<T>(): Promise<T | null> {
    return (this.sqlite.prepare(this.sql).get(...this.values) as T | undefined) ?? null;
  }

  async all<T>(): Promise<{ results: T[]; success: true; meta: { changes: number } }> {
    return { results: this.sqlite.prepare(this.sql).all(...this.values) as T[], success: true, meta: { changes: 0 } };
  }

  async run(): Promise<{ results: never[]; success: true; meta: { changes: number } }> {
    const result = this.sqlite.prepare(this.sql).run(...this.values);
    return { results: [], success: true, meta: { changes: Number(result.changes) } };
  }

  execute(): number {
    return Number(this.sqlite.prepare(this.sql).run(...this.values).changes);
  }
}

function createAdapter(sqlite: DatabaseSync): D1Database {
  return {
    prepare: (sql: string) => new SqlitePreparedStatement(sqlite, sql),
    batch: async (statements: SqlitePreparedStatement[]) => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map((statement) => ({ results: [], success: true, meta: { changes: statement.execute() } }));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  } as unknown as D1Database;
}

function identityRecord(overrides: Partial<SessionPrincipalRecord> = {}): SessionPrincipalRecord {
  const base: SessionPrincipalRecord = {
    session: {
      id: 'session-1',
      userId: 'user-1',
      tokenHash: 'hash:token',
      expiresAt: '2026-09-01T00:00:00.000Z',
    },
    user: {
      id: 'user-1',
      mobileE164: '+989121234567',
      status: 'active',
      accountRoles: ['candidate', 'employer'],
      createdAt: '2026-08-28T00:00:00.000Z',
      updatedAt: '2026-08-28T00:00:00.000Z',
    },
    staffRoles: [],
    organizationMemberships: [{ organizationId: 'org-1', role: 'recruiter', status: 'active' }],
  };
  return { ...base, ...overrides };
}

test('session cookie parser matches the exact host-only cookie and decodes its token', () => {
  assert.equal(readSessionToken('theme=light; __Host-health_session=opaque%2Etoken; other=1'), 'opaque.token');
  assert.equal(readSessionToken('__Host-health_session_extra=wrong'), null);
  assert.equal(readSessionToken('__Host-health_session='), null);
  assert.equal(readSessionToken('__Host-health_session=%E0%A4%A'), null);
});

test('active session resolves an immutable authorization principal', async () => {
  const record = identityRecord();
  const repository: SessionPrincipalRepository = {
    findBySessionTokenHash: async (hash) => hash === 'hash:token' ? record : null,
    revokeSession: async () => true,
  };
  const resolved = await resolveSessionIdentity({ token: 'opaque', now: '2026-08-28T10:00:00.000Z' }, {
    repository,
    hasher: { hashSessionToken: async () => 'hash:token' },
  });
  assert.equal(resolved.principal.userId, 'user-1');
  assert.deepEqual(resolved.principal.accountRoles, ['candidate', 'employer']);
  assert.equal(resolved.principal.organizationMemberships[0]?.organizationId, 'org-1');
  resolved.principal.accountRoles.pop();
  assert.deepEqual(record.user.accountRoles, ['candidate', 'employer']);
});

test('missing, expired, and revoked sessions are unauthorized', async () => {
  const repository: SessionPrincipalRepository = {
    findBySessionTokenHash: async () => identityRecord(),
    revokeSession: async () => true,
  };
  const dependencies = { repository, hasher: { hashSessionToken: async () => 'hash:token' } };
  await assert.rejects(
    () => resolveSessionIdentity({ token: null, now: '2026-08-28T10:00:00.000Z' }, dependencies),
    (error: unknown) => error instanceof OperationalError && error.code === 'unauthorized',
  );
  repository.findBySessionTokenHash = async () => identityRecord({
    session: { id: 'expired', userId: 'user-1', tokenHash: 'hash:token', expiresAt: '2026-08-28T09:00:00.000Z' },
  });
  await assert.rejects(
    () => resolveSessionIdentity({ token: 'opaque', now: '2026-08-28T10:00:00.000Z' }, dependencies),
    (error: unknown) => error instanceof OperationalError && error.code === 'unauthorized',
  );
  repository.findBySessionTokenHash = async () => identityRecord({
    session: { id: 'revoked', userId: 'user-1', tokenHash: 'hash:token', expiresAt: '2026-09-01T00:00:00.000Z', revokedAt: '2026-08-28T09:30:00.000Z' },
  });
  await assert.rejects(
    () => resolveSessionIdentity({ token: 'opaque', now: '2026-08-28T10:00:00.000Z' }, dependencies),
    (error: unknown) => error instanceof OperationalError && error.code === 'unauthorized',
  );
});

test('D1 principal store hydrates only active organization and staff access', async () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(JOB_SCHEMA_STATEMENTS.join(';\n'));
  const database = createAdapter(sqlite);
  await ensureApplicationPersistence(database);
  const now = '2026-08-28T09:00:00.000Z';
  sqlite.prepare(`INSERT INTO public_organizations (id, public_name, verification_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`)
    .run('org-1', 'مرکز یک', 'verified', now, now);
  sqlite.prepare(`INSERT INTO public_organizations (id, public_name, verification_status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`)
    .run('org-2', 'مرکز دو', 'verified', now, now);
  sqlite.prepare(`INSERT INTO app_users (id, mobile_e164, account_status, account_roles_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run('user-1', '+989121234567', 'active', '["candidate","employer"]', now, now);
  sqlite.prepare(`INSERT INTO app_sessions (id, user_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)`)
    .run('session-1', 'user-1', 'hash:token', now, '2026-09-28T09:00:00.000Z');
  sqlite.prepare(`INSERT INTO app_organization_memberships (id, organization_id, user_id, member_role, member_status, invited_at, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run('membership-1', 'org-1', 'user-1', 'owner', 'active', now, now);
  sqlite.prepare(`INSERT INTO app_organization_memberships (id, organization_id, user_id, member_role, member_status, invited_at) VALUES (?, ?, ?, ?, ?, ?)`)
    .run('membership-2', 'org-2', 'user-1', 'recruiter', 'revoked', now);
  sqlite.prepare(`INSERT INTO app_staff_assignments (user_id, staff_role, granted_at) VALUES (?, ?, ?)`)
    .run('user-1', 'support', now);
  sqlite.prepare(`INSERT INTO app_staff_assignments (user_id, staff_role, granted_at, revoked_at) VALUES (?, ?, ?, ?)`)
    .run('user-1', 'moderator', now, now);

  const record = await new D1SessionPrincipalStore(database).findBySessionTokenHash('hash:token');
  assert.deepEqual(record?.user.accountRoles, ['candidate', 'employer']);
  assert.deepEqual(record?.organizationMemberships, [{ organizationId: 'org-1', role: 'owner', status: 'active' }]);
  assert.deepEqual(record?.staffRoles, ['support']);
  assert.equal(await new D1SessionPrincipalStore(database).findBySessionTokenHash('missing'), null);
  assert.equal(await new D1SessionPrincipalStore(database).revokeSession('session-1', '2026-08-28T10:00:00.000Z'), true);
  assert.equal((sqlite.prepare(`SELECT revoked_at FROM app_sessions WHERE id = 'session-1'`).get() as { revoked_at: string }).revoked_at, '2026-08-28T10:00:00.000Z');
  sqlite.close();
});

test('session migration creates identity tables and indexed lookup paths', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0003_public_jobs_read.sql'), 'utf8'));
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0005_candidate_application_persistence.sql'), 'utf8'));
  sqlite.exec(readFileSync(join(process.cwd(), '.openai/drizzle/0006_operational_session_principal.sql'), 'utf8'));
  const tables = sqlite.prepare(
    `SELECT name FROM sqlite_master WHERE type = 'table' AND name IN
      ('app_sessions', 'app_organization_memberships', 'app_staff_assignments') ORDER BY name`,
  ).all() as Array<{ name: string }>;
  assert.equal(tables.length, 3);
  const plan = sqlite.prepare('EXPLAIN QUERY PLAN SELECT * FROM app_sessions WHERE token_hash = ? AND revoked_at IS NULL').all('hash:token') as Array<{ detail: string }>;
  assert.match(plan.map((step) => step.detail).join(' '), /idx_app_sessions_token_active|sqlite_autoindex_app_sessions_2/);
  sqlite.close();
});
