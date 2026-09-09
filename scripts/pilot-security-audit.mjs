import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const checks = [];

function requireSource(path, fragments) {
  const source = read(path);
  for (const fragment of fragments) {
    if (!source.includes(fragment)) throw new Error(`${path} is missing security contract: ${fragment}`);
    checks.push(`${path}:${fragment}`);
  }
}

requireSource('app/api/v1/private-files/[fileId]/content/route.ts', [
  'inspectPrivateUploadSecurity',
  "updateScanStatus(file.id, 'failed'",
  "new OperationalError('provider_unavailable'",
]);
requireSource('lib/infrastructure/http-malware-scanner.ts', [
  "url.protocol !== 'https:'",
  "redirect: 'error'",
  'Authorization: `Bearer ${this.token}`',
  '15_000',
  'body.length > 4096',
]);
requireSource('app/api/v1/admin/pilot-readiness/route.ts', [
  "hasStaffCapability(principal, 'manage_staff')",
  'RETENTION_POLICY_APPROVED',
  'createMalwareScannerRuntime',
  'createMapProviderRuntime',
]);
requireSource('lib/application/file-security-service.ts', [
  "status: input.mapProviderReady === true ? 'ready' : 'blocked'",
  "status: 'deferred'",
  'requireMalwareScan',
]);
requireSource('app/api/v1/public/map-tiles/[z]/[x]/[y]/route.ts', [
  'isValidIranMapTile',
  "'x-api-key': runtime.apiKey",
  "redirect: 'error'",
  "'X-Content-Type-Options': 'nosniff'",
]);
requireSource('lib/infrastructure/map-provider.ts', [
  "new URL('https://map.ir/shiveh')",
  "provider: 'preview-osm'",
  "url: '/api/v1/public/map-tiles/{z}/{x}/{y}'",
]);
requireSource('lib/domain/retention-policy.ts', [
  'must never be deleted by age alone',
  'Legal hold and an open abuse report must pause deletion',
  "approved: false",
]);
requireSource('app/api/v1/admin/retention-preview/route.ts', [
  'export async function GET',
  'RetentionPreviewService',
  'ensureRetentionPreviewPersistence',
]);
requireSource('lib/application/retention-preview-service.ts', [
  "hasStaffCapability(principal, 'manage_staff')",
  'deletionEnabled: false',
  'containsPersonalData: false',
  'legalHoldRegistryReady: false',
]);
const retentionMutationSurface = `${read('app/api/v1/admin/retention-preview/route.ts')}\n${read('lib/infrastructure/d1-retention-preview-store.ts')}`;
if (/export async function (?:POST|PUT|PATCH|DELETE)|\.delete\s*\(/.test(retentionMutationSurface)) {
  throw new Error('Retention preview must not expose a mutation or object-deletion surface.');
}
checks.push('retention-preview-is-read-only');
requireSource('app/admin-dashboard.tsx', [
  "id: 'security'",
  'این صفحه تأیید امنیتی صادر نمی‌کند',
  'بازبینی انسانی ضروری',
  'حذف غیرفعال',
  'اجرای بازیابی از این صفحه ممکن نیست',
  'بازیابی روی دیتابیس فعال فقط با تأیید مسئول رخداد انجام می‌شود',
  'نسخه دوم مستقل فایل‌های خصوصی R2 هنوز تنظیم نشده است',
  'آزمون واقعی بازیابی و زمان RTO/RPO هنوز ثبت نشده است',
  "value: '۴ ساعت'",
  "value: '۱۵ دقیقه'",
  "value: '۲۴ ساعت'",
  'تمرین فقط با داده ساختگی، محیط جدا و تأییدکننده مستقل اجرا می‌شود',
  'fixture شامل داده شخصی یا فایل واقعی کاربر است',
  "id: 'recovery'",
  "assignee: 'مالک محصول'",
  "assignee: 'مسئول فنی سامانه'",
  "assignee: 'بازبین مستقل امنیت و بازیابی'",
  '۳ از ۳ نقش مشخص',
  'جداسازی دسترسی مسئول فنی و بازبین مستقل هنوز پیکربندی نشده است',
  'دیتابیس تمرینی جدا با داده ساختگی آماده است',
  'فعال‌سازی R2 در حساب Cloudflare هنوز انجام نشده است',
  'هر ۱۷ migration جاری و گردش استخدام کاملاً ساختگی',
  '۳ آماده · ۲ باز · ۱ متوقف',
  'شناسه‌های صریحاً تمرینی',
  'فقط پس از اجرای واقعی تکمیل می‌شود و اطلاعات شخصی نمی‌پذیرد',
]);
const adminSecuritySurface = read('app/admin-dashboard.tsx');
if (/b160e278-9d1d-4fdb-b167-0e8fadc9ef81|karibeyabi-salamat-drill-db|00000001-0000003c/.test(adminSecuritySurface)) {
  throw new Error('Admin UI must not expose drill resource names, ids, or bookmarks.');
}
if (/\/api\/v1\/admin\/(?:restore|recovery)|time-travel\s+restore|\.delete\s*\(/.test(adminSecuritySurface)) {
  throw new Error('Security review UI must not expose recovery or destructive execution commands.');
}
checks.push('security-runbook-has-no-execution-surface');
requireSource('ops/drill/wrangler.drill.jsonc', [
  'karibeyabi-salamat-drill-control',
  'karibeyabi-salamat-drill-db',
  '"binding": "DRILL_DB"',
  '"migrations_dir": "../../.openai/drizzle"',
]);
requireSource('ops/drill/seed.sql', [
  "'drill-user-candidate'",
  "'drill-user-employer'",
  "'drill-org-1'",
  "'drill-application-1'",
  'این آگهی فقط برای تمرین بازیابی است و فرصت واقعی نیست',
]);
const drillConfig = read('ops/drill/wrangler.drill.jsonc');
const drillSeed = read('ops/drill/seed.sql');
const drillManifest = JSON.parse(read('ops/drill/fixtures/manifest.json'));
if (drillConfig.includes('2c2364b6-0e07-4e6a-85d3-a8d98c8c9ef7')) {
  throw new Error('Drill config must never reference the active public database.');
}
if (/\b(?:DELETE\s+FROM|DROP\s+(?:TABLE|DATABASE)|TRUNCATE|ALTER\s+TABLE)\b/i.test(drillSeed)) {
  throw new Error('Drill seed must be additive and contain no destructive or schema-changing SQL.');
}
if (drillManifest.author !== 'alidr2' || drillManifest.last_modified_by !== 'alidr2' || drillManifest.contains_real_personal_data !== false) {
  throw new Error('Drill fixture manifest metadata or privacy declaration is invalid.');
}
if (!drillManifest.files.every((file) => file.object_key.startsWith('drill/fixtures/') && /^[a-f0-9]{64}$/.test(file.sha256))) {
  throw new Error('Drill fixture object keys and checksums must be constrained and explicit.');
}
checks.push('drill-environment-is-isolated-and-synthetic');
requireSource('proxy.ts', [
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Referrer-Policy',
  'Permissions-Policy',
]);

const publicMap = read('app/real-map.tsx');
const readiness = `${read('lib/application/file-security-service.ts')}\n${read('app/api/v1/admin/pilot-readiness/route.ts')}`;
if (publicMap.includes('tile.openstreetmap.org') && !readiness.includes("'preview-osm'")) {
  throw new Error('Preview OSM tiles are not represented by an explicit pilot blocker.');
}
checks.push('preview-map-provider-is-explicitly-blocking');

console.log(`Pilot security contracts passed: ${checks.length}`);
