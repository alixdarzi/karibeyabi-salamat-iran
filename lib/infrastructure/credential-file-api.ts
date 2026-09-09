import { CredentialService } from '../application/credential-service.js';
import { PrivateDownloadService } from '../application/private-download-service.js';
import { D1CredentialFileStore, ensureCredentialFilePersistence } from './d1-credential-file-store.js';

async function hash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, '0')).join('');
}

export async function createCredentialService(database: D1Database): Promise<CredentialService> {
  await ensureCredentialFilePersistence(database);
  return new CredentialService({
    repository: new D1CredentialFileStore(database),
    ids: { create: () => crypto.randomUUID() },
  });
}

export async function createPrivateDownloadService(database: D1Database): Promise<PrivateDownloadService> {
  await ensureCredentialFilePersistence(database);
  return new PrivateDownloadService({
    repository: new D1CredentialFileStore(database),
    ids: { create: () => crypto.randomUUID() },
    tokens: {
      create: () => `${crypto.randomUUID()}${crypto.randomUUID()}`,
      hash,
    },
  });
}

export function credentialIdFromRequest(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return parts.includes('credentials') ? parts[parts.indexOf('credentials') + 1] ?? '' : '';
}

export function privateFileIdFromRequest(request: Request): string {
  const parts = new URL(request.url).pathname.split('/').filter(Boolean).map(decodeURIComponent);
  return parts.includes('private-files') ? parts[parts.indexOf('private-files') + 1] ?? '' : '';
}
