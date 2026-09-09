import type { CreateUploadTicketBody } from '../contracts/api-v1.js';
import type {
  AuditWriter,
  FileAccessWriter,
  PrivateFileAccessPolicy,
  PrivateFileRepository,
  PrivateFileStore,
} from '../contracts/providers.js';
import type { EntityId, IsoDateTime, PrivateFile } from '../domain/model.js';
import { FILE_POLICIES } from '../domain/policy.js';
import { OperationalError } from './errors.js';

interface PrivateFileDependencies {
  repository: PrivateFileRepository;
  store: PrivateFileStore;
  accessPolicy: PrivateFileAccessPolicy;
  accessWriter: FileAccessWriter;
  audit: AuditWriter;
  newId: () => EntityId;
}

function validateUpload(input: CreateUploadTicketBody): void {
  const policy = FILE_POLICIES[input.purpose];
  if (!input.filename.trim() || /[/\\\0]/.test(input.filename)) {
    throw new OperationalError('validation_error', 'نام فایل معتبر نیست.');
  }
  if (!policy.contentTypes.includes(input.contentType)) {
    throw new OperationalError('file_rejected', 'نوع فایل مجاز نیست.');
  }
  if (input.sizeBytes <= 0 || input.sizeBytes > policy.maxBytes) {
    throw new OperationalError('file_rejected', 'حجم فایل خارج از محدوده مجاز است.');
  }
  if (!/^[a-f0-9]{64}$/i.test(input.sha256)) {
    throw new OperationalError('validation_error', 'اثر انگشت فایل معتبر نیست.');
  }
}

export async function createPrivateUploadTicket(
  input: { ownerUserId: EntityId; file: CreateUploadTicketBody; now: IsoDateTime },
  dependencies: PrivateFileDependencies,
): Promise<{ fileId: EntityId; uploadUrl: string; expiresAt: IsoDateTime }> {
  validateUpload(input.file);
  const fileId = dependencies.newId();
  const ticket = await dependencies.store.createUploadTicket({
    fileId,
    ownerUserId: input.ownerUserId,
    purpose: input.file.purpose,
    contentType: input.file.contentType,
    sizeBytes: input.file.sizeBytes,
    expiresInSeconds: 10 * 60,
  });
  const file: PrivateFile = {
    id: fileId,
    ownerUserId: input.ownerUserId,
    purpose: input.file.purpose,
    objectKey: ticket.objectKey,
    originalFilename: input.file.filename.trim(),
    contentType: input.file.contentType,
    sizeBytes: input.file.sizeBytes,
    sha256: input.file.sha256.toLowerCase(),
    scanStatus: 'pending',
    createdAt: input.now,
  };
  await dependencies.repository.create(file);
  await dependencies.accessWriter.append({
    fileId,
    viewerUserId: input.ownerUserId,
    action: 'upload_ticket_created',
    occurredAt: input.now,
  });
  await dependencies.audit.append({
    actorUserId: input.ownerUserId,
    action: 'private_file.upload_ticket_created',
    entityType: 'private_file',
    entityId: fileId,
    metadata: { purpose: file.purpose, sizeBytes: file.sizeBytes },
    occurredAt: input.now,
  });
  return { fileId, uploadUrl: ticket.uploadUrl, expiresAt: ticket.expiresAt };
}

export async function createPrivateDownloadTicket(
  input: {
    fileId: EntityId;
    viewerUserId: EntityId;
    now: IsoDateTime;
    contextEntityType?: string;
    contextEntityId?: EntityId;
  },
  dependencies: PrivateFileDependencies,
): Promise<{ downloadUrl: string; expiresAt: IsoDateTime }> {
  const file = await dependencies.repository.findById(input.fileId);
  if (!file || file.deletedAt) throw new OperationalError('not_found', 'فایل پیدا نشد.');
  if (file.scanStatus !== 'clean') throw new OperationalError('file_rejected', 'فایل هنوز قابل دریافت نیست.');
  const allowed = await dependencies.accessPolicy.canDownload({
    file,
    viewerUserId: input.viewerUserId,
    contextEntityType: input.contextEntityType,
    contextEntityId: input.contextEntityId,
  });
  if (!allowed) throw new OperationalError('forbidden', 'دسترسی به این فایل مجاز نیست.');
  const ticket = await dependencies.store.createDownloadTicket({
    file,
    viewerUserId: input.viewerUserId,
    expiresInSeconds: 5 * 60,
  });
  await dependencies.accessWriter.append({
    fileId: file.id,
    viewerUserId: input.viewerUserId,
    action: 'download_ticket_created',
    contextEntityType: input.contextEntityType,
    contextEntityId: input.contextEntityId,
    occurredAt: input.now,
  });
  return ticket;
}
