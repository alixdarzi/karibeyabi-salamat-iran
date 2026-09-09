import type {
  CreatePrivateDownloadTicketBody,
  PrivateDownloadTicketView,
} from '../lib/contracts/credentials';
import type { ApiSuccess } from '../lib/contracts/api-v1';

export async function downloadPrivateResource(body: CreatePrivateDownloadTicketBody): Promise<void> {
  const response = await fetch('/api/v1/private-files/download-tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json() as ApiSuccess<PrivateDownloadTicketView> | { error?: { message?: string } };
  if (!response.ok || !('data' in result)) {
    throw new Error('error' in result ? result.error?.message : 'ساخت بلیت دریافت فایل ممکن نشد.');
  }
  const link = document.createElement('a');
  link.href = result.data.downloadUrl;
  link.download = result.data.filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
}
