'use client';

import { FormEvent, useEffect, useState } from 'react';
import type { ApiSuccess } from '../lib/contracts/api-v1';
import type {
  MarketConversationView,
  MarketConversationWorkspace,
  MarketMessageReportQueueItem,
  MarketMessageReportReceipt,
} from '../lib/contracts/market-conversations';
import useModalFocus from './use-modal-focus';

const reportReasons: Array<{ value: MarketMessageReportQueueItem['reasonCode']; label: string }> = [
  { value: 'misleading_information', label: 'اطلاعات گمراه‌کننده' },
  { value: 'privacy_violation', label: 'نقض حریم خصوصی' },
  { value: 'harassment', label: 'رفتار نامناسب یا آزار' },
  { value: 'payment_request', label: 'درخواست وجه یا پیش‌پرداخت' },
  { value: 'impersonation', label: 'جعل هویت' },
  { value: 'other', label: 'سایر موارد' },
];

async function payload<T>(response: Response): Promise<T> {
  const result = await response.json() as ApiSuccess<T> | { error?: { message?: string } };
  if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'دریافت اطلاعات ممکن نشد.');
  return result.data;
}

export default function MarketConversationPanel({ initialListingId, onClose }: { initialListingId?: string; onClose: () => void }) {
  const dialogRef = useModalFocus<HTMLElement>(onClose);
  const [workspace, setWorkspace] = useState<MarketConversationWorkspace>({ conversations: [] });
  const [active, setActive] = useState<MarketConversationView | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'sending'>('loading');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [reportingId, setReportingId] = useState<string>();
  const [reasonCode, setReasonCode] = useState<MarketMessageReportQueueItem['reasonCode']>('misleading_information');
  const [reportDetails, setReportDetails] = useState('');

  async function refreshWorkspace() {
    const response = await fetch('/api/v1/me/market-conversations', { cache: 'no-store', headers: { Accept: 'application/json' } });
    setWorkspace(await payload<MarketConversationWorkspace>(response));
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = initialListingId
          ? await fetch(`/api/v1/market/listings/${encodeURIComponent(initialListingId)}/conversations`, { method: 'POST', headers: { Accept: 'application/json' } })
          : null;
        const started = response ? await payload<MarketConversationView>(response) : null;
        const inboxResponse = await fetch('/api/v1/me/market-conversations', { cache: 'no-store', headers: { Accept: 'application/json' } });
        const inbox = await payload<MarketConversationWorkspace>(inboxResponse);
        if (!cancelled) { setActive(started); setWorkspace(inbox); setState('ready'); }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'گفت‌وگو در دسترس نیست.');
          setState('ready');
          void refreshWorkspace().catch(() => undefined);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [initialListingId]);

  async function openConversation(id: string) {
    setError('');
    setState('loading');
    try {
      const response = await fetch(`/api/v1/me/market-conversations/${encodeURIComponent(id)}`, { cache: 'no-store', headers: { Accept: 'application/json' } });
      setActive(await payload<MarketConversationView>(response));
      await refreshWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'گفت‌وگو در دسترس نیست.');
    } finally {
      setState('ready');
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!active || !body.trim()) return;
    setState('sending');
    setError('');
    try {
      const response = await fetch(`/api/v1/me/market-conversations/${encodeURIComponent(active.id)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ body: body.trim() }),
      });
      setActive(await payload<MarketConversationView>(response));
      setBody('');
      await refreshWorkspace();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ارسال پیام ممکن نشد.');
    } finally {
      setState('ready');
    }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportingId) return;
    setState('sending');
    setError('');
    try {
      const response = await fetch(`/api/v1/market/messages/${encodeURIComponent(reportingId)}/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ reasonCode, details: reportDetails.trim() || undefined }),
      });
      await payload<MarketMessageReportReceipt>(response);
      setReportingId(undefined);
      setReportDetails('');
      setError('گزارش محرمانه ثبت شد؛ پشتیبانی فقط همین پیام را می‌بیند.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت گزارش ممکن نشد.');
    } finally {
      setState('ready');
    }
  }

  return <div className="market-chat-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget && state !== 'sending') onClose(); }}>
    <section ref={dialogRef} className="market-chat-panel" role="dialog" aria-modal="true" aria-labelledby="market-chat-title" tabIndex={-1}>
      <header><div><span>گفت‌وگوی امن داخل سایت</span><h2 id="market-chat-title">پیام‌های بازار سلامت</h2></div><button type="button" onClick={onClose} aria-label="بستن گفت‌وگو">×</button></header>
      <div className="market-chat-layout">
        <aside aria-label="فهرست گفت‌وگوها"><strong>گفت‌وگوها</strong>{workspace.conversations.length ? workspace.conversations.map((item) => <button type="button" key={item.id} className={active?.id === item.id ? 'active' : ''} onClick={() => void openConversation(item.id)}><span>{item.listingKind === 'equipment' ? 'تجهیزات' : 'فضا'} · {item.participantRole === 'owner' ? 'شما آگهی‌دهنده‌اید' : 'شما علاقه‌مندید'}</span><b>{item.listingTitle}</b><small>{item.lastMessagePreview ?? 'هنوز پیامی نوشته نشده'}{item.unreadCount > 0 && <em>{item.unreadCount.toLocaleString('fa-IR')}</em>}</small></button>) : <p>هنوز گفت‌وگویی ندارید.</p>}</aside>
        <div className="market-chat-thread">
          {state === 'loading' ? <div className="market-chat-empty">در حال دریافت گفت‌وگو…</div> : active ? <>
            <div className="market-chat-thread-head"><div><strong>{active.listingTitle}</strong><span>{active.participantRole === 'owner' ? 'گفت‌وگو با علاقه‌مند' : 'گفت‌وگو با مالک آگهی'}</span></div><small>{active.canSend ? 'فعال' : 'فقط خواندنی'}</small></div>
            <div className="market-chat-messages" aria-live="polite">{active.messages.length ? active.messages.map((item) => { const mine = item.senderRole === active.participantRole; return <article className={mine ? 'mine' : ''} key={item.id}><span>{mine ? 'شما' : item.senderRole === 'owner' ? 'مالک آگهی' : 'علاقه‌مند'}</span><p>{item.body}</p><footer><time>{new Date(item.createdAt).toLocaleString('fa-IR', { dateStyle: 'short', timeStyle: 'short' })}</time>{!mine && <button type="button" onClick={() => { setReportingId(item.id); setError(''); }}>گزارش همین پیام</button>}</footer></article>; }) : <div className="market-chat-empty">برای حفظ زمینه، درباره همین آگهی پیام بنویسید.</div>}</div>
            {reportingId && <form className="market-chat-report" onSubmit={submitReport}><strong>گزارش محرمانه همین پیام</strong><select value={reasonCode} onChange={(event) => setReasonCode(event.target.value as MarketMessageReportQueueItem['reasonCode'])}>{reportReasons.map((reason) => <option value={reason.value} key={reason.value}>{reason.label}</option>)}</select><textarea value={reportDetails} maxLength={1000} onChange={(event) => setReportDetails(event.target.value)} placeholder="توضیح اختیاری" /><div><button type="button" onClick={() => setReportingId(undefined)}>انصراف</button><button className="primary-button" type="submit">ثبت گزارش</button></div></form>}
            {!reportingId && <form className="market-chat-compose" onSubmit={send}><label><span className="sr-only">متن پیام</span><textarea value={body} maxLength={2000} disabled={!active.canSend || state === 'sending'} onChange={(event) => setBody(event.target.value)} placeholder={active.canSend ? 'پیام شما درباره همین آگهی…' : 'این آگهی فعال نیست و گفت‌وگو فقط خواندنی است.'} /></label><button className="primary-button" type="submit" disabled={!active.canSend || state === 'sending' || !body.trim()}>{state === 'sending' ? 'در حال ارسال…' : 'ارسال'}</button></form>}
          </> : <div className="market-chat-empty">یک گفت‌وگو را انتخاب کنید یا از صفحه آگهی گفت‌وگوی تازه بسازید.</div>}
          {error && <p className="market-chat-status" role="status">{error}</p>}
          <p className="market-chat-boundary">شماره تماس عمومی نمی‌شود؛ پرداخت، قرارداد و تضمین معامله داخل سایت انجام نمی‌شود.</p>
        </div>
      </div>
    </section>
  </div>;
}
