import { CandidateProfileService } from '../application/candidate-profile-service.js';
import { ResumeUploadService } from '../application/resume-upload-service.js';
import { D1ApplicationStore } from './d1-application-store.js';

async function hash(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, '0')).join('');
}

export function createResumeUploadService(database: D1Database): ResumeUploadService {
  return new ResumeUploadService({
    repository: new D1ApplicationStore(database),
    ids: { create: () => crypto.randomUUID() },
    tokens: {
      create: () => `${crypto.randomUUID()}${crypto.randomUUID()}`,
      hash,
    },
  });
}

export function createCandidateProfileService(database: D1Database): CandidateProfileService {
  const store = new D1ApplicationStore(database);
  return new CandidateProfileService({
    profiles: store,
    privateFiles: store,
    ids: { create: () => crypto.randomUUID() },
  });
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (item) => item.toString(16).padStart(2, '0')).join('');
}
