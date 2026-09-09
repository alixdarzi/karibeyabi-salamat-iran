'use client';
/* eslint-disable @next/next/no-html-link-for-pages */

import { useState } from 'react';
import type { PublicHealthMarketListing } from '../../../lib/contracts/public-health-market';
import RealMap from '../../real-map';
import MarketListingReportDialog from '../../market-listing-report-dialog';
import UiIcon from '../../ui-icon';

export default function StandaloneMarketListing({ listing, source }: { listing: PublicHealthMarketListing; source: 'persistent' | 'demo_fallback' }) {
  const [notice, setNotice] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const kindLabel = listing.kind === 'equipment' ? 'تجهیزات و ملزومات پزشکی' : 'مطب و فضاهای درمانی';
  const returnUrl = `/?market=${encodeURIComponent(listing.kind)}&listing=${encodeURIComponent(listing.id)}#health-market-content`;
  const conversationUrl = `/?market=${encodeURIComponent(listing.kind)}&listing=${encodeURIComponent(listing.id)}&conversation=1#health-market-content`;
  const point = listing.kind === 'spaces' && listing.latitude !== undefined && listing.longitude !== undefined
    ? [{ id: listing.id, label: `${listing.city}، حوالی ${listing.district}`, latitude: listing.latitude, longitude: listing.longitude, radius: 850 }]
    : [];

  async function shareListing() {
    const shareData = { title: `${listing.title} در ${listing.city}`, text: `${listing.title} · ${listing.price}`, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(window.location.href);
        setNotice('لینک آگهی کپی شد.');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setNotice('می‌توانید نشانی همین صفحه را برای دیگران بفرستید.');
    }
  }

  return (
    <main className="standalone-job-page standalone-market-page">
      <header className="standalone-job-header">
        <a className="brand" href="/" aria-label="کاریابی سلامت، صفحه نخست"><span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span></a>
        <a className="secondary-button compact-link" href={returnUrl}><UiIcon name="storefront" size={18} />همه آگهی‌های این بخش</a>
      </header>

      <div className="standalone-job-shell">
        <nav className="job-breadcrumb" aria-label="مسیر صفحه"><a href="/">صفحه نخست</a><span aria-hidden="true">‹</span><a href={returnUrl}>{kindLabel}</a><span aria-hidden="true">‹</span><strong>{listing.title}</strong></nav>
        <article className="standalone-job-card">
          <div className="standalone-job-main market-standalone-main">
            <div className="job-share-top">
              <div className="market-card-badges"><b className={listing.verified ? 'checked' : 'unchecked'}>{listing.verified ? 'هویت آگهی‌دهنده بررسی‌شده' : 'در انتظار بررسی'}</b>{listing.fresh && <b className="new">جدید</b>}</div>
              <button className="share-job-button" type="button" onClick={shareListing}><UiIcon name="share" size={18} />اشتراک‌گذاری</button>
            </div>
            <div className="market-standalone-heading"><span className={`market-listing-art ${listing.kind}`}>{listing.glyph}</span><div><p className="section-kicker">{listing.category} · {kindLabel}</p><h1>{listing.title}</h1><p className="market-detail-seller">{listing.seller} · {listing.city}، {listing.district}</p></div></div>
            <strong className="market-detail-price">{listing.price}</strong>
            <section className="detail-section"><h2>درباره آگهی</h2><p>{listing.summary}</p></section>
            <dl className="market-detail-facts">{listing.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            {point.length > 0 && <section className="market-space-map standalone-market-map"><div><strong>محدوده تقریبی فضا</strong><span>{listing.city}، حوالی {listing.district} · نشانی دقیق عمومی نیست</span></div><RealMap points={point} selectedId={listing.id} compact ariaLabel={`نقشه تقریبی ${listing.title} در ${listing.district}`} /></section>}
            <div className="market-safety-note"><span>!</span><p><strong>بررسی پیش از توافق</strong>{listing.kind === 'equipment' ? ' سلامت، اصالت، سرویس و مالکیت دستگاه را حضوری بررسی کنید.' : ' کاربری، مجوز، سند و شرایط قرارداد را از مراجع مرتبط بررسی کنید.'}</p></div>
            <div className="privacy-note market-contact-policy"><span>◉</span><p><strong>تماس داخل محصول</strong> شماره تلفن و نشانی دقیق در صفحه عمومی نمایش داده نمی‌شوند؛ گفت‌وگو از داخل سایت شروع می‌شود.</p></div>
          </div>

          <aside className="standalone-job-action" aria-label="اقدام برای این آگهی">
            <p>برای سؤال درباره آگهی، یک گفت‌وگوی داخلی با آگهی‌دهنده شروع کنید.</p>
            <a className="primary-button full" href={conversationUrl}>شروع گفت‌وگوی داخلی</a>
            <button className="secondary-button full" type="button" onClick={shareListing}><UiIcon name="share" size={18} />فرستادن برای دیگران</button>
            <button className="job-report-button full" type="button" onClick={() => setReportOpen(true)}><UiIcon name="warning" size={18} />گزارش این آگهی</button>
            {notice && <p className="share-notice" role="status">{notice}</p>}
            <small>{source === 'persistent' ? 'اطلاعات این آگهی از منبع پایدار خوانده شده است.' : 'این آگهی بخشی از داده‌های نمایشی پیش‌نمایش است.'}</small>
          </aside>
        </article>
      </div>
      {reportOpen && <MarketListingReportDialog listingId={listing.id} listingKind={listing.kind} title={listing.title} mode={source === 'persistent' ? 'operational' : 'demo'} onClose={() => setReportOpen(false)} onSubmitted={setNotice} />}
    </main>
  );
}
