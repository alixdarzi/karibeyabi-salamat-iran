import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
const css = read('app/globals.css');
const page = read('app/page.tsx');
const candidate = read('app/candidate-dashboard.tsx');
const employer = read('app/employer-dashboard.tsx');
const admin = read('app/admin-dashboard.tsx');
const market = read('app/health-market.tsx');
const auth = read('app/auth-onboarding.tsx');
const marketForm = read('app/health-market-listing-form.tsx');
const applicationForm = read('app/application-form.tsx');
const engagement = read('app/application-engagement.tsx');
const notifications = read('app/in-app-notifications.tsx');
const modalHook = read('app/use-modal-focus.ts');
const locationFields = read('app/iran-location-fields.tsx');

function luminance(hex) {
  const channels = hex.match(/[a-f\d]{2}/gi).map((value) => Number.parseInt(value, 16) / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

const checks = [
  ['visible keyboard focus', css.includes(':focus-visible') && css.includes('outline: 3px solid #0b4f9c')],
  ['44px interactive target floor', css.includes('min-inline-size: 44px') && css.includes('min-block-size: 44px')],
  ['reduced motion support', css.includes('@media (prefers-reduced-motion: reduce)') && css.includes('animation: none !important')],
  ['skip link on public page', page.includes('className="skip-link"') && page.includes('id="main-content"')],
  ['mobile public navigation is keyboard trapped', page.includes('mobile-menu-trigger') && page.includes('role="dialog"') && page.includes('aria-controls="mobile-site-navigation"') && page.includes('mobileMenuRef = useModalFocus')],
  ['skip links on dashboards', [candidate, employer, admin].every((source) => source.includes('className="skip-link"') && source.includes('tabIndex={-1}'))],
  ['skip link on health market', market.includes('className="skip-link"') && market.includes('id="health-market-content"')],
  ['modal focus trap and restore', modalHook.includes("event.key !== 'Tab'") && modalHook.includes('previousFocus?.focus()') && modalHook.includes("event.key === 'Escape'")],
  ['all dialogs use modal focus', [auth, marketForm, admin, applicationForm, engagement, notifications].every((source) => source.includes('useModalFocus'))],
  ['all dialogs expose modal semantics', [auth, marketForm, admin, applicationForm, engagement, notifications].every((source) => source.includes('aria-modal="true"') && source.includes('aria-labelledby='))],
  ['application questions expose inline errors', applicationForm.includes('aria-describedby={error') && applicationForm.includes('role="alert"')],
  ['engagement and notifications expose live states', engagement.includes('aria-live="polite"') && engagement.includes('role="alert"') && notifications.includes('aria-live="polite"') && notifications.includes('role="alert"')],
  ['selected controls expose state', !page.includes('className="view-switch"') && page.includes('className="latest-jobs-grid"') && candidate.includes('aria-pressed={applicationFilter') && employer.includes('aria-pressed={candidateFilter') && market.includes('aria-pressed={kind ===')],
  ['city picker is a keyboard-operable capped combobox', locationFields.includes('role="combobox"') && locationFields.includes('aria-autocomplete="list"') && locationFields.includes('role="listbox"') && locationFields.includes("event.key === 'ArrowDown'") && locationFields.includes("event.key === 'Escape'") && locationFields.includes('limit: 7')],
  ['core palette reaches 4.5:1 contrast', [['17324d', 'f6fbff'], ['60758b', 'ffffff'], ['246bce', 'ffffff'], ['18866b', 'ffffff'], ['9b6b13', 'ffffff']].every(([foreground, background]) => contrast(foreground, background) >= 4.5)],
  ['heavy public experiences are lazy loaded', ['candidate-dashboard', 'employer-dashboard', 'admin-dashboard', 'health-market', 'iran-aggregate-map', 'application-form'].every((moduleName) => page.includes(`lazy(() => import('./${moduleName}'))`))],
  ['dashboard communication experiences are lazy loaded', [candidate, employer].every((source) => source.includes("lazy(() => import('./application-engagement'))") && source.includes("lazy(() => import('./in-app-notifications'))"))],
  ['dashboards use semantic icon navigation', [candidate, employer, admin].every((source) => source.includes('UiIcon') && source.includes('icon: UiIconName')) && admin.includes('admin-more-button') && admin.includes('aria-labelledby="admin-mobile-menu-title"')],
  ['security review separates automated evidence from manual sign-off', admin.includes("activeTab === 'security'") && admin.includes('کنترل‌های دارای پوشش خودکار') && admin.includes('بازبینی انسانی ضروری') && admin.includes('این صفحه تأیید امنیتی صادر نمی‌کند')],
  ['recovery and incident runbooks use named semantic sections', admin.includes('aria-labelledby="recovery-runbook-title"') && admin.includes('aria-labelledby="incident-runbook-title"') && admin.includes('راهنمای بازیابی داده') && admin.includes('پاسخ‌گویی به رخداد')],
  ['recovery objectives and drill expose named semantic sections', admin.includes('aria-labelledby="recovery-objectives-title"') && admin.includes('aria-labelledby="recovery-drill-title"') && admin.includes('معیار قبولی') && admin.includes('شرایط توقف فوری')],
  ['recovery workspace exposes named role, environment, fixture and evidence sections', admin.includes("activeTab === 'recovery'") && ['recovery-role-title', 'recovery-environment-title', 'recovery-fixture-title', 'recovery-evidence-title'].every((id) => admin.includes(`aria-labelledby="${id}"`))],
];

for (const [name, passed] of checks) assert.equal(passed, true, `Accessibility contract failed: ${name}`);
console.log(`Accessibility contracts passed: ${checks.length}`);
