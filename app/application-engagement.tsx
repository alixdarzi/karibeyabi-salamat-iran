'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import type { ApiSuccess } from '../lib/contracts/api-v1';
import type {
  ApplicationEngagementView,
  CreateInterviewProposalBody,
  InterviewMethod,
  InterviewProposalView,
} from '../lib/contracts/application-engagement';
import useModalFocus from './use-modal-focus';
import ReportDialog from './report-dialog';

type EngagementTab = 'messages' | 'interview' | 'notes';

interface ApplicationEngagementProps {
  applicationId: string;
  role: 'candidate' | 'employer';
  mode: 'demo' | 'operational';
  initialTab?: EngagementTab;
  onClose: () => void;
  onChange?: () => void;
}

function futureLocalInput(days: number, hour: number): string {
  const value = new Date();
  value.setDate(value.getDate() + days);
  value.setHours(hour, 0, 0, 0);
  const offset = value.getTimezoneOffset() * 60_000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 16);
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('fa-IR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function methodLabel(method: InterviewMethod): string {
  if (method === 'in_person') return 'حضوری';
  if (method === 'video') return 'ویدیویی';
  return 'تلفنی';
}

function demoView(applicationId: string, role: 'candidate' | 'employer'): ApplicationEngagementView {
  const firstStart = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  firstStart.setHours(10, 30, 0, 0);
  const secondStart = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  secondStart.setHours(16, 0, 0, 0);
  return {
    applicationId,
    messages: [
      {
        id: 'demo-message-1',
        senderUserId: 'demo-employer',
        senderRole: 'employer',
        body: 'سلام، رزومه شما بررسی شد. اگر زمان‌های پیشنهادی مناسب است یکی را انتخاب کنید.',
        createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
      },
      {
        id: 'demo-message-2',
        senderUserId: 'demo-candidate',
        senderRole: 'candidate',
        body: 'سلام، ممنون. زمان مناسب را از بخش مصاحبه انتخاب می‌کنم.',
        createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
        readAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
      },
    ],
    interviewProposals: [{
      id: 'demo-proposal-1',
      proposedByUserId: 'demo-employer',
      method: 'in_person',
      locationLabel: 'شعبه ونک',
      options: [
        {
          id: 'demo-option-1',
          startsAt: firstStart.toISOString(),
          endsAt: new Date(firstStart.getTime() + 45 * 60 * 1000).toISOString(),
        },
        {
          id: 'demo-option-2',
          startsAt: secondStart.toISOString(),
          endsAt: new Date(secondStart.getTime() + 45 * 60 * 1000).toISOString(),
        },
      ],
      status: 'proposed',
      createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    }],
    ...(role === 'employer' ? {
      employerNotes: [{
        id: 'demo-note-1',
        authorUserId: 'demo-employer',
        body: 'سابقه ICU مناسب است؛ درباره تاریخ شروع سؤال شود.',
        createdAt: new Date(Date.now() - 70 * 60 * 1000).toISOString(),
      }],
    } : {}),
  };
}

async function responseMessage(response: Response): Promise<string> {
  try {
    const payload = await response.json() as { error?: { message?: string } };
    return payload.error?.message ?? 'انجام عملیات ممکن نشد.';
  } catch {
    return 'انجام عملیات ممکن نشد.';
  }
}

export default function ApplicationEngagement({
  applicationId,
  role,
  mode,
  initialTab = 'messages',
  onClose,
  onChange,
}: ApplicationEngagementProps) {
  const [reportedMessage, setReportedMessage] = useState<{ id: string; label: string } | null>(null);
  const panelRef = useModalFocus<HTMLDivElement>(onClose, !reportedMessage);
  const [activeTab, setActiveTab] = useState<EngagementTab>(initialTab);
  const [view, setView] = useState<ApplicationEngagementView | null>(() => mode === 'demo' ? demoView(applicationId, role) : null);
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'error'>(() => mode === 'demo' ? 'ready' : 'loading');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [reportNotice, setReportNotice] = useState('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<InterviewMethod>('in_person');
  const [location, setLocation] = useState('شعبه مرکزی');
  const [times, setTimes] = useState([
    futureLocalInput(2, 10),
    futureLocalInput(3, 16),
    futureLocalInput(4, 14),
  ]);

  useEffect(() => {
    if (mode === 'demo') return;
    const controller = new AbortController();
    fetch(`/api/v1/applications/${encodeURIComponent(applicationId)}/engagement`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(await responseMessage(response));
        return response.json() as Promise<ApiSuccess<ApplicationEngagementView>>;
      })
      .then((result) => {
        setView(result.data);
        setState('ready');
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof Error ? caught.message : 'دریافت ارتباطات ممکن نشد.');
        setState('error');
      });
    return () => controller.abort();
  }, [applicationId, mode]);

  const activeProposal = useMemo(
    () => view?.interviewProposals.find((proposal) => proposal.status === 'proposed'),
    [view],
  );

  async function mutate(url: string, request: RequestInit, fallback: string): Promise<ApplicationEngagementView | null> {
    setState('saving');
    setError('');
    try {
      const response = await fetch(url, {
        ...request,
        headers: { 'Content-Type': 'application/json', ...(request.headers ?? {}) },
      });
      if (!response.ok) throw new Error(await responseMessage(response));
      const result = await response.json() as ApiSuccess<ApplicationEngagementView>;
      setView(result.data);
      setState('ready');
      onChange?.();
      return result.data;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : fallback);
      setState('error');
      return null;
    }
  }

  async function submitMessage(event: FormEvent) {
    event.preventDefault();
    const body = message.trim();
    if (!body) return;
    if (mode === 'demo') {
      setView((current) => current ? {
        ...current,
        messages: [...current.messages, {
          id: `demo-message-${Date.now()}`,
          senderUserId: `demo-${role}`,
          senderRole: role,
          body,
          createdAt: new Date().toISOString(),
        }],
      } : current);
      setMessage('');
      return;
    }
    const result = await mutate(
      `/api/v1/applications/${encodeURIComponent(applicationId)}/messages`,
      { method: 'POST', body: JSON.stringify({ body }) },
      'ارسال پیام ممکن نشد.',
    );
    if (result) setMessage('');
  }

  async function submitNote(event: FormEvent) {
    event.preventDefault();
    const body = note.trim();
    if (!body || role !== 'employer') return;
    if (mode === 'demo') {
      setView((current) => current ? {
        ...current,
        employerNotes: [{
          id: `demo-note-${Date.now()}`,
          authorUserId: 'demo-employer',
          body,
          createdAt: new Date().toISOString(),
        }, ...(current.employerNotes ?? [])],
      } : current);
      setNote('');
      return;
    }
    const result = await mutate(
      `/api/v1/applications/${encodeURIComponent(applicationId)}/notes`,
      { method: 'POST', body: JSON.stringify({ body }) },
      'ثبت یادداشت ممکن نشد.',
    );
    if (result) setNote('');
  }

  async function submitProposal(event: FormEvent) {
    event.preventDefault();
    const options = times.filter(Boolean).map((startsAt) => {
      const start = new Date(startsAt);
      return {
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 45 * 60 * 1000).toISOString(),
      };
    });
    if (options.length < 2) {
      setError('حداقل دو زمان پیشنهادی لازم است.');
      return;
    }
    const proposal: CreateInterviewProposalBody = {
      method,
      locationLabel: method === 'in_person' ? location : undefined,
      options,
    };
    if (mode === 'demo') {
      const demoProposal: InterviewProposalView = {
        id: `demo-proposal-${Date.now()}`,
        proposedByUserId: 'demo-employer',
        method,
        locationLabel: proposal.locationLabel,
        options: options.map((option, index) => ({
          id: `demo-option-${Date.now()}-${index}`,
          startsAt: option.startsAt,
          endsAt: option.endsAt,
        })),
        status: 'proposed',
        createdAt: new Date().toISOString(),
      };
      setView((current) => current ? {
        ...current,
        interviewProposals: [demoProposal, ...current.interviewProposals],
      } : current);
      return;
    }
    await mutate(
      `/api/v1/applications/${encodeURIComponent(applicationId)}/interview-proposals`,
      { method: 'POST', body: JSON.stringify(proposal) },
      'ارسال زمان‌های مصاحبه ممکن نشد.',
    );
  }

  async function respondToProposal(proposal: InterviewProposalView, action: 'select' | 'decline', optionId?: string) {
    if (mode === 'demo') {
      setView((current) => current ? {
        ...current,
        interviewProposals: current.interviewProposals.map((item) => item.id === proposal.id ? {
          ...item,
          status: action === 'select' ? 'scheduled' : 'declined',
          selectedOptionId: action === 'select' ? optionId : undefined,
          respondedAt: new Date().toISOString(),
        } : item),
      } : current);
      return;
    }
    await mutate(
      `/api/v1/applications/${encodeURIComponent(applicationId)}/interview-proposals/${encodeURIComponent(proposal.id)}`,
      { method: 'PATCH', body: JSON.stringify({ action, optionId }) },
      'ثبت پاسخ مصاحبه ممکن نشد.',
    );
  }

  return (
    <div className="engagement-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div
        className="engagement-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="engagement-title"
        aria-describedby="engagement-description"
        ref={panelRef}
        tabIndex={-1}
      >
        <header className="engagement-header">
          <div>
            <span className="eyebrow">ارتباط امن درخواست</span>
            <h2 id="engagement-title">پیام و هماهنگی مصاحبه</h2>
            <p id="engagement-description">همه ارتباطات فقط به همین درخواست متصل‌اند.</p>
          </div>
          <button type="button" className="engagement-close" onClick={onClose} aria-label="بستن پنجره">×</button>
        </header>

        <nav className="engagement-tabs" aria-label="بخش‌های ارتباط درخواست">
          <button type="button" aria-pressed={activeTab === 'messages'} className={activeTab === 'messages' ? 'active' : ''} onClick={() => setActiveTab('messages')}>پیام‌ها</button>
          <button type="button" aria-pressed={activeTab === 'interview'} className={activeTab === 'interview' ? 'active' : ''} onClick={() => setActiveTab('interview')}>مصاحبه</button>
          {role === 'employer' && <button type="button" aria-pressed={activeTab === 'notes'} className={activeTab === 'notes' ? 'active' : ''} onClick={() => setActiveTab('notes')}>یادداشت داخلی</button>}
        </nav>

        {state === 'loading' && <div className="engagement-state" role="status">در حال دریافت اطلاعات…</div>}
        {error && <div className="engagement-error" role="alert">{error}</div>}

        {view && activeTab === 'messages' && (
          <section className="engagement-section" aria-labelledby="messages-title">
            <div className="engagement-section-head"><h3 id="messages-title">گفت‌وگوی همین درخواست</h3><span>{view.messages.length.toLocaleString('fa-IR')} پیام</span></div>
            <div className="message-thread" aria-live="polite">
              {view.messages.map((item) => {
                const mine = item.senderRole === role;
                return (
                  <article className={mine ? 'message-bubble mine' : 'message-bubble'} key={item.id}>
                    <small>{mine ? 'شما' : item.senderRole === 'candidate' ? 'کارجو' : 'مرکز'}</small>
                    <p>{item.body}</p>
                    <footer><time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>{!mine && <button type="button" onClick={() => setReportedMessage({ id: item.id, label: `پیام ${item.senderRole === 'candidate' ? 'کارجو' : 'مرکز'} در همین درخواست` })}>گزارش</button>}</footer>
                  </article>
                );
              })}
              {view.messages.length === 0 && <div className="engagement-empty"><strong>هنوز پیامی نیست</strong><p>اولین پیام را کوتاه و روشن بنویسید.</p></div>}
            </div>
            <form className="message-composer" onSubmit={submitMessage}>
              <label htmlFor="application-message">پیام جدید</label>
              <textarea id="application-message" value={message} maxLength={2000} onChange={(event) => setMessage(event.target.value)} placeholder="پیام خود را بنویسید…" />
              <div><small>{message.length.toLocaleString('fa-IR')} از ۲۰۰۰</small><button type="submit" disabled={!message.trim() || state === 'saving'}>ارسال پیام</button></div>
            </form>
            {reportNotice && <p className="engagement-report-notice" role="status">{reportNotice}</p>}
          </section>
        )}

        {view && activeTab === 'interview' && (
          <section className="engagement-section" aria-labelledby="interview-title">
            <div className="engagement-section-head"><h3 id="interview-title">زمان مصاحبه</h3><span>هماهنگی بدون رفت‌وبرگشت</span></div>
            <div className="proposal-list">
              {view.interviewProposals.map((proposal) => (
                <article className="proposal-card" key={proposal.id}>
                  <div className="proposal-meta">
                    <div><strong>{methodLabel(proposal.method)}</strong>{proposal.locationLabel && <small>{proposal.locationLabel}</small>}</div>
                    <span className={`proposal-status ${proposal.status}`}>{proposal.status === 'proposed' ? 'منتظر انتخاب' : proposal.status === 'scheduled' ? 'تنظیم‌شده' : proposal.status === 'declined' ? 'پذیرفته نشد' : 'لغوشده'}</span>
                  </div>
                  <div className="proposal-options">
                    {proposal.options.map((option) => {
                      const selected = proposal.selectedOptionId === option.id;
                      return (
                        <button
                          type="button"
                          key={option.id}
                          className={selected ? 'selected' : ''}
                          disabled={role !== 'candidate' || proposal.status !== 'proposed'}
                          onClick={() => void respondToProposal(proposal, 'select', option.id)}
                        >
                          <strong>{formatDateTime(option.startsAt)}</strong>
                          <small>تا {new Intl.DateTimeFormat('fa-IR', { timeStyle: 'short' }).format(new Date(option.endsAt))}</small>
                        </button>
                      );
                    })}
                  </div>
                  {role === 'candidate' && proposal.status === 'proposed' && <button type="button" className="decline-proposal" onClick={() => void respondToProposal(proposal, 'decline')}>هیچ‌کدام مناسب نیست</button>}
                </article>
              ))}
              {view.interviewProposals.length === 0 && <div className="engagement-empty"><strong>هنوز زمانی پیشنهاد نشده</strong><p>{role === 'employer' ? 'دو یا سه زمان مناسب را پیشنهاد کنید.' : 'پس از بررسی مرکز، زمان‌ها همین‌جا نمایش داده می‌شوند.'}</p></div>}
            </div>

            {role === 'employer' && !activeProposal && (
              <form className="proposal-form" onSubmit={submitProposal}>
                <h4>پیشنهاد زمان‌های جدید</h4>
                <div className="proposal-form-grid">
                  <label><span>روش مصاحبه</span><select value={method} onChange={(event) => setMethod(event.target.value as InterviewMethod)}><option value="in_person">حضوری</option><option value="video">ویدیویی</option><option value="phone">تلفنی</option></select></label>
                  {method === 'in_person' && <label><span>محل تقریبی</span><input value={location} maxLength={160} onChange={(event) => setLocation(event.target.value)} /></label>}
                </div>
                <div className="proposal-time-fields">
                  {times.map((time, index) => (
                    <label key={index}><span>زمان {index + 1 === 1 ? 'اول' : index + 1 === 2 ? 'دوم' : 'سوم'}</span><input type="datetime-local" value={time} onChange={(event) => setTimes((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} /></label>
                  ))}
                </div>
                <p>مدت هر گزینه ۴۵ دقیقه است؛ حداقل دو زمان لازم است.</p>
                <button type="submit" disabled={state === 'saving'}>ارسال پیشنهاد مصاحبه</button>
              </form>
            )}
          </section>
        )}

        {view && role === 'employer' && activeTab === 'notes' && (
          <section className="engagement-section" aria-labelledby="notes-title">
            <div className="engagement-section-head"><h3 id="notes-title">یادداشت خصوصی تیم استخدام</h3><span>برای کارجو نمایش داده نمی‌شود</span></div>
            <form className="note-composer" onSubmit={submitNote}>
              <label htmlFor="employer-note">یادداشت جدید</label>
              <textarea id="employer-note" value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} placeholder="نکته داخلی برای ادامه بررسی…" />
              <button type="submit" disabled={!note.trim() || state === 'saving'}>ثبت یادداشت داخلی</button>
            </form>
            <div className="note-list">
              {(view.employerNotes ?? []).map((item) => <article key={item.id}><p>{item.body}</p><time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time></article>)}
              {(view.employerNotes ?? []).length === 0 && <div className="engagement-empty"><strong>یادداشتی ثبت نشده</strong><p>این بخش فقط برای اعضای فعال همین مرکز است.</p></div>}
            </div>
          </section>
        )}

        <footer className="engagement-footer">
          <span>پیامک واقعی در این پیش‌نمایش فعال نیست.</span>
          <button type="button" onClick={onClose}>بستن</button>
        </footer>
      </div>
      {reportedMessage && <ReportDialog targetType="message" targetId={reportedMessage.id} title={reportedMessage.label} mode={mode} onClose={() => setReportedMessage(null)} onSubmitted={setReportNotice} />}
    </div>
  );
}
