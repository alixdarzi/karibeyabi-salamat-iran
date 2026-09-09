/* eslint-disable @next/next/no-html-link-for-pages */

export default function MarketListingNotFound() {
  return (
    <main className="standalone-job-page standalone-market-page">
      <header className="standalone-job-header"><a className="brand" href="/"><span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span></a></header>
      <div className="standalone-job-state"><span className="state-glyph" aria-hidden="true">⌕</span><h1>این آگهی در دسترس نیست</h1><p>ممکن است آگهی بسته، منقضی یا از نمایش عمومی خارج شده باشد.</p><a className="primary-button" href="/?market=equipment#health-market-content">مشاهده بازار سلامت</a></div>
    </main>
  );
}
