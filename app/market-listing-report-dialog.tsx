'use client';

import { FormEvent, useMemo, useState } from 'react';
import type { ApiSuccess } from '../lib/contracts/api-v1';
import type { MarketListingReportReasonCode, MarketListingReportReceipt } from '../lib/contracts/market-listing-reports';
import type { PublicHealthMarketKind } from '../lib/contracts/public-health-market';
import useModalFocus from './use-modal-focus';

const sharedReasons: Array<{ value: MarketListingReportReasonCode; label: string }> = [
  { value: 'misleading_information', label: 'اطلاعات یا تصاویر گمراه‌کننده' },
  { value: 'ownership_or_authority', label: 'مالکیت یا اختیار واگذاری نامشخص' },
  { value: 'privacy_violation', label: 'نقض حریم خصوصی یا نمایش نشانی دقیق' },
  { value: 'payment_request', label: 'درخواست پرداخت مشکوک' },
  { value: 'other', label: 'سایر موارد' },
];

async function responseMessage(response: Response): Promise<string> {
  try {
    const payload = await response.json() as { error?: { message?: string } };
    return payload.error?.message ?? 'ثبت گزارش ممکن نشد.';
  } catch {
    return 'ثبت گزارش ممکن نشد.';
  }
}

export default function MarketListingReportDialog({
  listingId,
  listingKind,
  title,
  mode,
  onClose,
  onSubmitted,
}: {
  listingId: string;
  listingKind: PublicHealthMarketKind;
  title: string;
  mode: 'demo' | 'operational';
  onClose: () => void;
  onSubmitted?: (message: string) => void;
}) {
  const dialogRef = useModalFocus<HTMLElement>(onClose);
  const reasons = useMemo(() => listingKind === 'equipment'
    ? [
      sharedReasons[0],
      { value: 'unsafe_equipment' as const, label: 'ایمنی، سرویس یا وضعیت فنی مشکوک' },
      { value: 'suspected_counterfeit' as const, label: 'احتمال اصالت یا هویت تجاری نادرست' },
      ...sharedReasons.slice(1),
    ]
    : [
      sharedReasons[0],
      { value: 'space_use_or_license' as const, label: 'کاربری یا مجوز فضای درمانی نامعتبر' },
      ...sharedReasons.slice(1),
    ], [listingKind]);
  const [reasonCode, setReasonCode] = useState<MarketListingReportReasonCode>('misleading_information');
  const [details, setDetails] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'done'>('idle');
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (mode === 'demo') {
      setState('done');
      onSubmitted?.('گزارش نمایشی ثبت شد؛ در حالت آزمایشی چیزی در پایگاه داده ذخیره نمی‌شود.');
      return;
    }
    setState('saving');
    try {
      const response = await fetch(`/api/v1/market/listings/${encodeURIComponent(listingId)}/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ reasonCode, details: details.trim() || undefined }),
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      const result = await response.json() as ApiSuccess<MarketListingReportReceipt>;
      setState('done');
      onSubmitted?.(`گزارش شما با شناسه ${result.data.id.slice(0, 8)} در صف اختصاصی بازار ثبت شد.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت گزارش ممکن نشد.');
      setState('idle');
    }
  }

  return (
    <div className="report-overlay" onMouseDown={(event) => { if (event.currentTarget === event.target && state !== 'saving') onClose(); }}>
      <section ref={dialogRef} className="report-dialog" role="dialog" aria-modal="true" aria-labelledby="market-listing-report-title" tabIndex={-1}>
        <header><div><span>گزارش محرمانه بازار</span><h2 id="market-listing-report-title">گزارش این آگهی</h2></div><button type="button" onClick={onClose} disabled={state === 'saving'} aria-label="بستن پنجره گزارش">×</button></header>
        {state === 'done' ? <div className="report-done"><span aria-hidden="true">✓</span><h3>گزارش دریافت شد</h3><p>تیم بررسی فقط داده عمومی همین آگهی و توضیح لازم شما را می‌بیند.</p><button className="primary-button full" type="button" onClick={onClose}>بستن</button></div> : <form onSubmit={submit}>
          <p className="report-target">مورد گزارش: <strong>{title}</strong></p>
          <label><span>دلیل اصلی</span><select value={reasonCode} onChange={(event) => setReasonCode(event.target.value as MarketListingReportReasonCode)}>{reasons.map((reason) => <option value={reason.value} key={reason.value}>{reason.label}</option>)}</select></label>
          <label><span>توضیح تکمیلی <small>اختیاری</small></span><textarea value={details} maxLength={1000} onChange={(event) => setDetails(event.target.value)} placeholder="فقط جزئیاتی را بنویسید که برای بررسی همین آگهی لازم است…" /><small>{details.length.toLocaleString('fa-IR')} از ۱۰۰۰</small></label>
          <div className="report-privacy"><span aria-hidden="true">◉</span><p>شماره تماس، نشانی خصوصی و گفت‌وگوهای شما وارد صف گزارش آگهی نمی‌شوند.</p></div>
          {mode === 'demo' && <p className="report-demo-note">این نسخه نمایشی است؛ در حالت عملیاتی گزارش با شناسه، زمان و سابقه اقدام ثبت می‌شود.</p>}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <footer><button className="secondary-button" type="button" onClick={onClose} disabled={state === 'saving'}>انصراف</button><button className="primary-button" type="submit" disabled={state === 'saving'}>{state === 'saving' ? 'در حال ثبت…' : 'ثبت گزارش'}</button></footer>
        </form>}
      </section>
    </div>
  );
}
