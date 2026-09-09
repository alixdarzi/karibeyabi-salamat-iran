'use client';

import { FormEvent, useState } from 'react';
import type {
  AbuseReportReasonCode,
  AbuseReportReceipt,
  AbuseReportTargetType,
} from '../lib/contracts/abuse-reports';
import type { ApiSuccess } from '../lib/contracts/api-v1';
import useModalFocus from './use-modal-focus';

const reasons: Array<{ value: AbuseReportReasonCode; label: string }> = [
  { value: 'misleading_information', label: 'اطلاعات گمراه‌کننده' },
  { value: 'privacy_violation', label: 'نقض حریم خصوصی' },
  { value: 'harassment', label: 'رفتار نامناسب یا آزار' },
  { value: 'payment_request', label: 'درخواست وجه از کارجو' },
  { value: 'unrelated_documents', label: 'درخواست مدرک نامرتبط' },
  { value: 'impersonation', label: 'جعل هویت یا نام مرکز' },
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

export default function ReportDialog({
  targetType,
  targetId,
  title,
  mode,
  onClose,
  onSubmitted,
}: {
  targetType: AbuseReportTargetType;
  targetId: string;
  title: string;
  mode: 'demo' | 'operational';
  onClose: () => void;
  onSubmitted?: (message: string) => void;
}) {
  const dialogRef = useModalFocus<HTMLElement>(onClose);
  const [reasonCode, setReasonCode] = useState<AbuseReportReasonCode>('misleading_information');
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
      const response = await fetch('/api/v1/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ targetType, targetId, reasonCode, details: details.trim() || undefined }),
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      const result = await response.json() as ApiSuccess<AbuseReportReceipt>;
      setState('done');
      onSubmitted?.(`گزارش شما با شناسه ${result.data.id.slice(0, 8)} ثبت شد و در صف بررسی قرار گرفت.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت گزارش ممکن نشد.');
      setState('idle');
    }
  }

  return (
    <div className="report-overlay" onMouseDown={(event) => { if (event.currentTarget === event.target && state !== 'saving') onClose(); }}>
      <section ref={dialogRef} className="report-dialog" role="dialog" aria-modal="true" aria-labelledby="report-dialog-title" tabIndex={-1}>
        <header>
          <div><span>گزارش محرمانه</span><h2 id="report-dialog-title">گزارش {targetType === 'message' ? 'پیام' : 'آگهی'}</h2></div>
          <button type="button" onClick={onClose} disabled={state === 'saving'} aria-label="بستن پنجره گزارش">×</button>
        </header>
        {state === 'done' ? (
          <div className="report-done"><span aria-hidden="true">✓</span><h3>گزارش دریافت شد</h3><p>تیم پشتیبانی فقط اطلاعات مرتبط با همین گزارش را بررسی می‌کند.</p><button className="primary-button full" type="button" onClick={onClose}>بستن</button></div>
        ) : (
          <form onSubmit={submit}>
            <p className="report-target">مورد گزارش: <strong>{title}</strong></p>
            <label><span>دلیل اصلی</span><select value={reasonCode} onChange={(event) => setReasonCode(event.target.value as AbuseReportReasonCode)}>{reasons.map((reason) => <option value={reason.value} key={reason.value}>{reason.label}</option>)}</select></label>
            <label><span>توضیح تکمیلی <small>اختیاری</small></span><textarea value={details} maxLength={1000} onChange={(event) => setDetails(event.target.value)} placeholder="فقط جزئیات لازم برای بررسی را بنویسید…" /><small>{details.length.toLocaleString('fa-IR')} از ۱۰۰۰</small></label>
            <div className="report-privacy"><span aria-hidden="true">◉</span><p>{targetType === 'message' ? 'فقط همین پیام علامت‌خورده به پرونده پیوند می‌خورد؛ پشتیبانی به کل گفت‌وگو دسترسی ندارد.' : 'شماره تماس یا اطلاعات خصوصی شما در صف عمومی بررسی نمایش داده نمی‌شود.'}</p></div>
            {mode === 'demo' && <p className="report-demo-note">این حساب آزمایشی است؛ ثبت فقط برای نمایش تجربه کاربری انجام می‌شود.</p>}
            {error && <p className="auth-error" role="alert">{error}</p>}
            <footer><button className="secondary-button" type="button" onClick={onClose} disabled={state === 'saving'}>انصراف</button><button className="primary-button" type="submit" disabled={state === 'saving'}>{state === 'saving' ? 'در حال ثبت…' : 'ثبت گزارش'}</button></footer>
          </form>
        )}
      </section>
    </div>
  );
}
