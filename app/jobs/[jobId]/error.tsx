'use client';
/* eslint-disable @next/next/no-html-link-for-pages */

export default function JobPageError({ reset }: { reset: () => void }) {
  return (
    <main className="standalone-job-page">
      <header className="standalone-job-header"><a className="brand" href="/"><span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span></a></header>
      <div className="standalone-job-state"><span className="state-glyph" aria-hidden="true">!</span><h1>نمایش آگهی با مشکل روبه‌رو شد</h1><p>دوباره تلاش کنید؛ اگر مشکل ادامه داشت، از صفحه فرصت‌ها وارد شوید.</p><div className="state-actions"><button className="primary-button" type="button" onClick={reset}>تلاش دوباره</button><a className="secondary-button" href="/#jobs">بازگشت به فرصت‌ها</a></div></div>
    </main>
  );
}
