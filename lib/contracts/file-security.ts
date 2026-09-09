import type { PrivateFilePurpose } from '../domain/model.js';

export type MalwareScanVerdict =
  | { verdict: 'clean'; reference: string }
  | { verdict: 'blocked'; reference: string }
  | { verdict: 'unavailable'; reference: string };

export interface MalwareScanInput {
  fileId: string;
  purpose: PrivateFilePurpose;
  contentType: string;
  sha256: string;
  bytes: Uint8Array;
}

export interface MalwareScanner {
  readonly providerName: string;
  scan(input: MalwareScanInput): Promise<MalwareScanVerdict>;
}

export type PrivateUploadSecurityResult =
  | { status: 'clean'; scannerReference: string; assurance: 'structural' | 'malware' }
  | { status: 'blocked'; scannerReference: string; reason: string }
  | { status: 'failed'; scannerReference: string; reason: string };

export interface PilotReadinessGate {
  id: 'malware_scanner' | 'retention_policy' | 'security_review' | 'map_provider' | 'sms_provider';
  label: string;
  status: 'ready' | 'blocked' | 'deferred';
  detail: string;
}

export interface PilotReadinessView {
  readyForPilot: boolean;
  blockingCount: number;
  checkedAt: string;
  retentionPolicyVersion: string;
  gates: PilotReadinessGate[];
}
