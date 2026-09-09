export const metadata = {
  title: 'اتصال اینترنت برقرار نیست',
  description: 'صفحه امن آفلاین کاریابی سلامت.',
};

export default function OfflinePage() {
  return (
    <main className="offline-page">
      <section className="offline-card">
        <span className="offline-mark" aria-hidden="true">⌁</span>
        <p className="section-kicker">اتصال موقتاً قطع است</p>
        <h1>اینترنت در دسترس نیست</h1>
        <p>اطلاعات شغلی و درخواست‌ها فقط از نسخه به‌روز خوانده می‌شوند. بعد از وصل‌شدن اینترنت دوباره تلاش کنید.</p>
        {/* A plain reload-safe link keeps the offline fallback independent from the app router. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="primary-button" href="/">تلاش دوباره</a>
        <small>هیچ اطلاعات شخصی یا درخواست تازه‌ای در حالت آفلاین ذخیره نمی‌شود.</small>
      </section>
    </main>
  );
}
