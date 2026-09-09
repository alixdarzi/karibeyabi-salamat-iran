import { env } from 'cloudflare:workers';
import { OperationalError } from '../../../../../../lib/application/errors';
import { createPrivateDownloadService, privateFileIdFromRequest } from '../../../../../../lib/infrastructure/credential-file-api';
import { operationalFailure, requireOperationalIdentity } from '../../../../../../lib/infrastructure/operational-api';

export const dynamic = 'force-dynamic';

function encodedFilename(value: string): string {
  return encodeURIComponent(value).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

export async function GET(request: Request) {
  try {
    const { database, principal } = await requireOperationalIdentity(request);
    const bucket = (env as unknown as { MARKET_FILES?: R2Bucket }).MARKET_FILES;
    if (!bucket) throw new OperationalError('provider_unavailable', 'فضای خصوصی فایل موقتاً در دسترس نیست.');
    const fileId = privateFileIdFromRequest(request);
    const service = await createPrivateDownloadService(database);
    const prepared = await service.prepareDownload(
      principal,
      fileId,
      new URL(request.url).searchParams.get('ticket') ?? '',
      new Date().toISOString(),
    );
    const object = await bucket.get(prepared.file.objectKey);
    if (!object) throw new OperationalError('not_found', 'محتوای فایل خصوصی پیدا نشد.');
    if (
      object.customMetadata?.fileId !== prepared.file.id
      || object.customMetadata?.ownerUserId !== prepared.file.ownerUserId
      || object.customMetadata?.sha256 !== prepared.file.sha256
    ) {
      throw new OperationalError('provider_unavailable', 'یکپارچگی فایل خصوصی قابل تأیید نیست.');
    }
    await service.consume(prepared.ticket, new Date().toISOString());
    return new Response(object.body, {
      status: 200,
      headers: {
        'Content-Type': prepared.file.contentType,
        'Content-Length': String(object.size),
        'Content-Disposition': `attachment; filename*=UTF-8''${encodedFilename(prepared.file.originalFilename)}`,
        'Cache-Control': 'private, no-store, max-age=0',
        Pragma: 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return operationalFailure(error);
  }
}
