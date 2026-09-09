/* eslint-disable @next/next/no-html-link-for-pages */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import UiIcon from '../../ui-icon';
import { buildPublicOrganizationMetadata } from '../../../lib/application/public-organization-metadata';
import { loadPublicOrganization } from '../../../lib/infrastructure/public-organization-source';

export const dynamic = 'force-dynamic';

type OrganizationPageProps = { params: Promise<{ organizationId: string }> };

export async function generateMetadata({ params }: OrganizationPageProps): Promise<Metadata> {
  const { organizationId } = await params;
  const result = await loadPublicOrganization(decodeURIComponent(organizationId));
  if (!result) {
    return {
      title: 'مرکز پیدا نشد',
      description: 'این صفحه مرکز درمانی در دسترس نیست.',
      robots: { index: false, follow: false },
      openGraph: { images: [] },
      twitter: { images: [] },
    };
  }
  const metadata = buildPublicOrganizationMetadata(result.organization);
  return {
    ...metadata,
    robots: { index: false, follow: false },
    openGraph: { title: metadata.title, description: metadata.description, type: 'website', images: [] },
    twitter: { card: 'summary', title: metadata.title, description: metadata.description, images: [] },
  };
}

export default async function OrganizationPage({ params }: OrganizationPageProps) {
  const { organizationId } = await params;
  const result = await loadPublicOrganization(decodeURIComponent(organizationId));
  if (!result) notFound();
  const { organization, source } = result;

  return (
    <main className="standalone-job-page organization-profile-page">
      <header className="standalone-job-header">
        <a className="brand" href="/" aria-label="کاریابی سلامت، صفحه نخست"><span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span></a>
        <a className="secondary-button compact-link" href="/#jobs"><UiIcon name="briefcase" size={18} />همه فرصت‌ها</a>
      </header>

      <div className="organization-profile-shell">
        <nav className="job-breadcrumb" aria-label="مسیر صفحه"><a href="/">صفحه نخست</a><span aria-hidden="true">‹</span><strong>{organization.name}</strong></nav>
        <section className="organization-profile-hero">
          <div className="organization-profile-mark" aria-hidden="true"><UiIcon name="buildings" size={31} /></div>
          <div className="organization-profile-heading">
            <div className="job-status-row"><span className={organization.verified ? 'verified' : 'pending'}>{organization.verified ? 'مرکز تأییدشده' : 'در انتظار بررسی'}</span><span className="organization-type-chip">{organization.type}</span></div>
            <h1>{organization.name}</h1>
            <p>{organization.introduction}</p>
          </div>
          <div className="organization-profile-summary" aria-label="خلاصه مرکز">
            <span><strong>{organization.branches.length.toLocaleString('fa-IR')}</strong><small>شعبه عمومی</small></span>
            <span><strong>{organization.activeJobs.length.toLocaleString('fa-IR')}</strong><small>فرصت فعال</small></span>
          </div>
        </section>

        <div className="organization-profile-grid">
          <section className="organization-profile-section" aria-labelledby="organization-jobs-title">
            <div className="organization-section-head"><div><p className="section-kicker">فرصت‌های فعال</p><h2 id="organization-jobs-title">همکاری با {organization.name}</h2></div><a href="/#jobs">جست‌وجوی همه فرصت‌ها</a></div>
            {organization.activeJobs.length > 0 ? (
              <div className="organization-job-list">
                {organization.activeJobs.map((job) => (
                  <article key={job.id} className="organization-job-card">
                    <div><span className={job.verified ? 'verified' : 'pending'}>{job.verified ? 'تأییدشده' : 'در حال بررسی'}</span>{job.fresh && <span className="fresh">جدید</span>}</div>
                    <h3><a href={`/jobs/${encodeURIComponent(job.id)}`}>{job.title}</a></h3>
                    <p>{job.city}، {job.district} · {job.schedule}</p>
                    <strong>{job.salary}</strong>
                    <a className="secondary-button" href={`/jobs/${encodeURIComponent(job.id)}`}>مشاهده فرصت</a>
                  </article>
                ))}
              </div>
            ) : <div className="organization-no-jobs"><span aria-hidden="true">⌕</span><h3>فعلاً فرصت فعالی ثبت نشده است</h3><p>برای فرصت‌های تازه می‌توانید بعداً دوباره این صفحه را ببینید.</p></div>}
          </section>

          <aside className="organization-profile-side">
            <section aria-labelledby="organization-branches-title">
              <p className="section-kicker">مکان‌های عمومی</p>
              <h2 id="organization-branches-title">شعب مرکز</h2>
              <div className="organization-branch-list">
                {organization.branches.map((branch) => <article key={branch.id}><span aria-hidden="true">◉</span><div><strong>{branch.name}</strong><p>{branch.city}، {branch.district}</p></div>{branch.primary && <small>شعبه اصلی</small>}</article>)}
              </div>
              <p className="organization-location-note">فقط شهر و محدوده عمومی شعب نمایش داده می‌شود؛ نشانی دقیق در صفحه عمومی قرار نمی‌گیرد.</p>
            </section>
            <section className="organization-trust-note"><span aria-hidden="true">✓</span><div><strong>{organization.verified ? 'اطلاعات مرکز بررسی شده است' : 'بررسی مرکز هنوز کامل نشده است'}</strong><p>{organization.verified ? 'نشان تأیید مربوط به هویت و اطلاعات ثبت‌شده مرکز است.' : 'تا تکمیل بررسی، وضعیت مرکز کنار فرصت‌ها نیز روشن نمایش داده می‌شود.'}</p></div></section>
            <small className="organization-source-note">{source === 'persistent' ? 'این صفحه از اطلاعات پایدار عمومی ساخته شده است.' : 'این صفحه بخشی از داده‌های نمایشی پیش‌نمایش است.'}</small>
          </aside>
        </div>
      </div>
    </main>
  );
}
