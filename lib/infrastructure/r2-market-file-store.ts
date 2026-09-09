import type { EntityId, PrivateFilePurpose } from '../domain/model.js';
import { FILE_POLICIES } from '../domain/policy.js';

type MarketFilePurpose = Extract<PrivateFilePurpose, 'market_listing_image' | 'market_listing_document'>;

export type PrivateMarketFileInput = {
  listingId: EntityId;
  ownerUserId: EntityId;
  fileId: EntityId;
  purpose: MarketFilePurpose;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  body: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob;
};

export function validatePrivateMarketFile(input: Omit<PrivateMarketFileInput, 'body'>): void {
  const policy = FILE_POLICIES[input.purpose];
  if (!input.filename.trim() || /[/\\\0]/.test(input.filename)) throw new Error('نام فایل معتبر نیست.');
  if (!policy.contentTypes.includes(input.contentType)) throw new Error('نوع فایل مجاز نیست.');
  if (input.sizeBytes <= 0 || input.sizeBytes > policy.maxBytes) throw new Error('حجم فایل مجاز نیست.');
  if (!/^[a-f0-9]{64}$/i.test(input.sha256)) throw new Error('اثر انگشت فایل معتبر نیست.');
}

export async function putPrivateMarketFile(bucket: R2Bucket, input: PrivateMarketFileInput): Promise<{ objectKey: string; etag: string }> {
  validatePrivateMarketFile(input);
  const objectKey = `market/${input.ownerUserId}/${input.listingId}/${input.fileId}`;
  const object = await bucket.put(objectKey, input.body, {
    httpMetadata: { contentType: input.contentType },
    customMetadata: {
      ownerUserId: input.ownerUserId,
      listingId: input.listingId,
      fileId: input.fileId,
      purpose: input.purpose,
      sha256: input.sha256.toLowerCase(),
      originalFilename: encodeURIComponent(input.filename.trim()),
    },
  });
  return { objectKey, etag: object.etag };
}

export async function deletePrivateMarketFile(bucket: R2Bucket, objectKey: string): Promise<void> {
  if (!objectKey.startsWith('market/')) throw new Error('مسیر فایل خصوصی معتبر نیست.');
  await bucket.delete(objectKey);
}
