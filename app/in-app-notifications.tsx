'use client';

import { useEffect, useState } from 'react';
import type { ApiSuccess } from '../lib/contracts/api-v1';
import type { InAppNotification } from '../lib/contracts/application-engagement';
import useModalFocus from './use-modal-focus';

interface InAppNotificationsProps {
  mode: 'demo' | 'operational';
  onClose: () => void;
  onOpenApplication: (applicationId: string) => void;
}

function demoNotifications(): InAppNotification[] {
  return [
    {
      id: 'demo-notification-1',
      type: 'interview_proposed',
      title: 'پیشنهاد زمان مصاحبه',
      body: 'مرکز دو زمان تازه برای مصاحبه پیشنهاد کرده است.',
      entityType: 'application',
      entityId: 'app-icu',
      createdAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
    },
    {
      id: 'demo-notification-2',
      type: 'message_received',
      title: 'پیام جدید درباره درخواست',
      body: 'یک پیام تازه در گفت‌وگوی درخواست دارید.',
      entityType: 'application',
      entityId: 'app-lab',
      createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
      readAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
    },
  ];
}

export default function InAppNotifications({ mode, onClose, onOpenApplication }: InAppNotificationsProps) {
  const panelRef = useModalFocus<HTMLDivElement>(onClose);
  const [items, setItems] = useState<InAppNotification[]>(() => mode === 'demo' ? demoNotifications() : []);
  const [state, setState] = useState<'loading' | 'ready' | 'saving' | 'error'>(() => mode === 'demo' ? 'ready' : 'loading');
  const [error, setError] = useState('');

  useEffect(() => {
    if (mode === 'demo') return;
    const controller = new AbortController();
    fetch('/api/v1/notifications', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) {
          const payload = await response.json() as { error?: { message?: string } };
          throw new Error(payload.error?.message ?? 'دریافت اعلان‌ها ممکن نشد.');
        }
        return response.json() as Promise<ApiSuccess<InAppNotification[]>>;
      })
      .then((result) => {
        setItems(result.data);
        setState('ready');
      })
      .catch((caught: unknown) => {
        if (caught instanceof DOMException && caught.name === 'AbortError') return;
        setError(caught instanceof Error ? caught.message : 'دریافت اعلان‌ها ممکن نشد.');
        setState('error');
      });
    return () => controller.abort();
  }, [mode]);

  async function markRead(ids: string[]) {
    if (ids.length === 0) return;
    if (mode === 'demo') {
      const readAt = new Date().toISOString();
      setItems((current) => current.map((item) => ids.includes(item.id) ? { ...item, readAt: item.readAt ?? readAt } : item));
      return;
    }
    setState('saving');
    setError('');
    try {
      const response = await fetch('/api/v1/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notificationIds: ids }),
      });
      if (!response.ok) {
        const payload = await response.json() as { error?: { message?: string } };
        throw new Error(payload.error?.message ?? 'به‌روزرسانی اعلان‌ها ممکن نشد.');
      }
      const result = await response.json() as ApiSuccess<InAppNotification[]>;
      setItems(result.data);
      setState('ready');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'به‌روزرسانی اعلان‌ها ممکن نشد.');
      setState('error');
    }
  }

  const unread = items.filter((item) => !item.readAt);

  return (
    <div className="engagement-overlay notification-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <div
        className="notification-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notification-title"
        aria-describedby="notification-description"
        ref={panelRef}
        tabIndex={-1}
      >
        <header className="engagement-header">
          <div>
            <span className="eyebrow">مرکز اعلان</span>
            <h2 id="notification-title">تغییرهای مهم درخواست‌ها</h2>
            <p id="notification-description">پیام، مصاحبه و نتیجه‌های مهم را یک‌جا ببینید.</p>
          </div>
          <button type="button" className="engagement-close" onClick={onClose} aria-label="بستن اعلان‌ها">×</button>
        </header>
        <div className="notification-toolbar">
          <span>{unread.length.toLocaleString('fa-IR')} خوانده‌نشده</span>
          <button type="button" onClick={() => void markRead(unread.map((item) => item.id))} disabled={unread.length === 0 || state === 'saving'}>خواندن همه</button>
        </div>
        {state === 'loading' && <div className="engagement-state" role="status">در حال دریافت اعلان‌ها…</div>}
        {error && <div className="engagement-error" role="alert">{error}</div>}
        <div className="notification-list" aria-live="polite">
          {items.map((item) => (
            <article className={item.readAt ? 'read' : 'unread'} key={item.id}>
              <span className="notification-glyph" aria-hidden="true">{item.type.startsWith('interview') ? 'مص' : 'پی'}</span>
              <div><strong>{item.title}</strong><p>{item.body}</p><time dateTime={item.createdAt}>{new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}</time></div>
              <button type="button" onClick={() => {
                void markRead([item.id]);
                onOpenApplication(item.entityId);
              }}>بازکردن درخواست</button>
            </article>
          ))}
          {items.length === 0 && state !== 'loading' && <div className="engagement-empty"><strong>اعلان تازه‌ای نیست</strong><p>تغییرهای مهم درخواست‌ها اینجا می‌آیند.</p></div>}
        </div>
        <footer className="engagement-footer"><span>رویدادهای عادی فقط داخل سایت ثبت می‌شوند.</span><button type="button" onClick={onClose}>بستن</button></footer>
      </div>
    </div>
  );
}
