'use client';
/* eslint-disable @next/next/no-html-link-for-pages */

import { useEffect, useState } from 'react';
import type { PublicJob } from '../../../lib/contracts/public-jobs';
import { recordProductEvent } from '../../../lib/application/analytics';
import RealMap from '../../real-map';
import ReportDialog from '../../report-dialog';
import UiIcon from '../../ui-icon';

export default function StandaloneJobDetail({ job, source }: { job: PublicJob; source: 'persistent' | 'demo_fallback' }) {
  const [shareNotice, setShareNotice] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const point = job.showApproximateLocation && job.latitude !== undefined && job.longitude !== undefined
    ? [{ id: job.id, label: `${job.city}، حوالی ${job.district}`, latitude: job.latitude, longitude: job.longitude, radius: 1050 }]
    : [];

  useEffect(() => {
    recordProductEvent('job_viewed', { jobRef: job.id, surface: 'job_detail_page' });
  }, [job.id]);

  async function shareJob() {
    const shareData = { title: `${job.title} در ${job.city}`, text: `${job.title} · ${job.employer}`, url: window.location.href };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(window.location.href);
        setShareNotice('لینک آگهی کپی شد.');
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setShareNotice('می‌توانید نشانی همین صفحه را برای دیگران بفرستید.');
    }
  }

  return (
    <main className="standalone-job-page">
      <header className="standalone-job-header">
        <a className="brand" href="/" aria-label="کاریابی سلامت، صفحه نخست"><span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span></a>
        <a className="secondary-button compact-link" href="/#jobs"><UiIcon name="briefcase" size={18} />همه فرصت‌ها</a>
      </header>

      <div className="standalone-job-shell">
        <nav className="job-breadcrumb" aria-label="مسیر صفحه"><a href="/">صفحه نخست</a><span aria-hidden="true">‹</span><a href="/#jobs">فرصت‌های شغلی</a><span aria-hidden="true">‹</span><strong>{job.title}</strong></nav>
        <article className="standalone-job-card">
          <div className="standalone-job-main">
            <div className="job-share-top">
              <div className="job-status-row"><span className={job.verified ? 'verified' : 'pending'}>{job.verified ? 'مرکز تأییدشده' : 'در انتظار بررسی'}</span>{job.fresh && <span className="fresh">جدید</span>}</div>
              <button className="share-job-button" type="button" onClick={shareJob}><UiIcon name="share" size={18} />اشتراک‌گذاری</button>
            </div>
            <p className="section-kicker">فرصت شغلی در حوزه سلامت</p>
            <h1>{job.title}</h1>
            <p className="detail-employer"><a className="organization-public-link" href={`/organizations/${encodeURIComponent(job.organizationId)}`}>{job.employer}</a> · {job.city}</p>
            <p className="detail-salary">{job.salary}</p>
            <div className="detail-facts"><span><small>نوع همکاری</small><strong>{job.schedule}</strong></span><span><small>محدوده کار</small><strong>{job.district}</strong></span><span><small>زمان شروع</small><strong>{job.availableFrom}</strong></span></div>
            <section className="detail-section"><h2>درباره موقعیت</h2><p>{job.description}</p></section>
            <section className="detail-section"><h2>شرایط اصلی</h2><div className="tag-row">{job.requirements.map((requirement) => <span key={requirement}>{requirement}</span>)}</div></section>
            {job.showApproximateLocation && point.length > 0 && (
              <section className="detail-location" aria-labelledby={`standalone-location-${job.id}`}>
                <div className="detail-location-head"><div><span aria-hidden="true">◉</span><div><h2 id={`standalone-location-${job.id}`}>محدوده تقریبی محل کار</h2><p>{job.city}، حوالی {job.district}</p></div></div><strong>اختیاری توسط کارفرما</strong></div>
                <RealMap points={point} selectedId={job.id} compact ariaLabel={`نقشه واقعی محدوده تقریبی محل کار در ${job.district} ${job.city}`} className="detail-location-map" />
                <p className="detail-location-caption">این دایره فقط محدوده عمومی را نشان می‌دهد؛ نشانی دقیق روی نقشه عمومی قرار نمی‌گیرد.</p>
              </section>
            )}
            <div className="privacy-note"><span>◉</span><p><strong>حریم خصوصی محل کار</strong> نشانی دقیق فقط بعد از ثبت درخواست داخلی و در زمان لازم نمایش داده می‌شود.</p></div>
          </div>

          <aside className="standalone-job-action" aria-label="اقدام برای این فرصت">
            <p>برای ثبت درخواست، ابتدا نقش کارجو را در پیش‌نمایش انتخاب کنید.</p>
            <a className="primary-button full" href={`/?job=${encodeURIComponent(job.id)}#jobs`} onClick={() => recordProductEvent('application_started', { jobRef: job.id, surface: 'job_detail_page' })}>ارسال درخواست</a>
            <button className="secondary-button full" type="button" onClick={shareJob}><UiIcon name="share" size={18} />فرستادن برای دیگران</button>
            <button className="job-report-button full" type="button" onClick={() => setReportOpen(true)}><UiIcon name="warning" size={18} />گزارش این آگهی</button>
            {shareNotice && <p className="share-notice" role="status">{shareNotice}</p>}
            <small>{source === 'persistent' ? 'اطلاعات این آگهی از منبع پایدار خوانده شده است.' : 'این آگهی بخشی از داده‌های نمایشی پیش‌نمایش است.'}</small>
          </aside>
        </article>
      </div>
      {reportOpen && <ReportDialog targetType="job" targetId={job.id} title={`${job.title} · ${job.employer}`} mode={source === 'persistent' ? 'operational' : 'demo'} onClose={() => setReportOpen(false)} onSubmitted={setShareNotice} />}
    </main>
  );
}
