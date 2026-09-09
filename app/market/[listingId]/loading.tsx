export default function LoadingMarketListingPage() {
  return (
    <main className="standalone-job-page standalone-market-page" aria-busy="true">
      <header className="standalone-job-header"><span className="brand"><span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span></span></header>
      <div className="standalone-job-state"><span className="job-loading-mark" aria-hidden="true" /><h1>در حال آماده‌کردن آگهی…</h1><p>جزئیات آگهی بازار سلامت تا چند لحظه دیگر نمایش داده می‌شود.</p></div>
    </main>
  );
}
