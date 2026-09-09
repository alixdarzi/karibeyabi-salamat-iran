'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import RealMap from './real-map';
import HealthMarketListingForm from './health-market-listing-form';
import MarketConversationPanel from './market-conversation-panel';
import MarketListingReportDialog from './market-listing-report-dialog';
import { IranCitySearchInput } from './iran-location-fields';
import {
  PUBLIC_HEALTH_MARKET_SEEDS,
  type PublicHealthMarketKind,
  type PublicHealthMarketListing,
  type PublicHealthMarketResponse,
} from '../lib/contracts/public-health-market';
import type { ApiSuccess } from '../lib/contracts/api-v1';
import type { OwnerMarketListingView, OwnerMarketWorkspace } from '../lib/contracts/market-operations';
import { matchesIranLocationSelection } from '../lib/reference/iran-locations';
import UiIcon from './ui-icon';

export type HealthMarketKind = PublicHealthMarketKind;
export type HealthMarketListing = PublicHealthMarketListing;

type HealthMarketProps = {
  initialKind: HealthMarketKind;
  initialListingId?: string;
  openConversationOnLoad?: boolean;
  onBack: () => void;
  mode: 'demo' | 'operational';
};

const equipmentItems = PUBLIC_HEALTH_MARKET_SEEDS.filter((item) => item.kind === 'equipment');
const spaceItems = PUBLIC_HEALTH_MARKET_SEEDS.filter((item) => item.kind === 'spaces');

const copy = {
  equipment: { eyebrow: 'نیازمندی‌های سلامت · آگهی فروش', title: 'تجهیزات و ملزومات پزشکی', lead: 'دستگاه و اقلام تخصصی را با وضعیت، قیمت و اطلاعات روشن ببینید و داخل سایت پیام بدهید.', search: 'نام دستگاه، برند یا مدل', empty: 'آگهی تجهیزی با این فیلترها پیدا نشد', action: 'ثبت آگهی تجهیزات' },
  spaces: { eyebrow: 'نیازمندی‌های سلامت · آگهی واگذاری', title: 'مطب و فضاهای درمانی', lead: 'فضای تخصصی را برای اجاره، فروش یا اشتراک با محدوده تقریبی و شرایط روشن پیدا کنید.', search: 'نوع فضا یا محله', empty: 'آگهی فضایی با این فیلترها پیدا نشد', action: 'ثبت آگهی فضا' },
};

function normalize(value: string) {
  return value.trim().toLocaleLowerCase('fa').replaceAll('ي', 'ی').replaceAll('ك', 'ک').replace(/[\u200c\s]+/g, ' ');
}

export default function HealthMarket({ initialKind, initialListingId, openConversationOnLoad = false, onBack, mode }: HealthMarketProps) {
  const [kind, setKind] = useState<HealthMarketKind>(initialKind);
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('همه شهرها');
  const [category, setCategory] = useState('همه دسته‌ها');
  const [view, setView] = useState<'list' | 'map'>('list');
  const [selectedId, setSelectedId] = useState(initialListingId ?? (kind === 'equipment' ? equipmentItems[0].id : spaceItems[0].id));
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [customItems, setCustomItems] = useState<HealthMarketListing[]>([]);
  const [baseItems, setBaseItems] = useState<HealthMarketListing[]>(() => [...PUBLIC_HEALTH_MARKET_SEEDS]);
  const [formOpen, setFormOpen] = useState(false);
  const [ownerListings, setOwnerListings] = useState<OwnerMarketListingView[]>([]);
  const [ownerState, setOwnerState] = useState<'idle' | 'loading' | 'ready' | 'error'>(() => mode === 'operational' ? 'loading' : 'idle');
  const [resubmitTarget, setResubmitTarget] = useState<{ id: string; expectedUpdatedAt: string } | undefined>();
  const [conversationListingId, setConversationListingId] = useState<string | undefined>();
  const [conversationOpen, setConversationOpen] = useState(false);
  const [reportListing, setReportListing] = useState<HealthMarketListing | null>(null);

  function refreshPublicListings() {
    fetch('/api/v1/market/listings', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<PublicHealthMarketResponse> : Promise.reject(new Error('market unavailable')))
      .then((data) => { if (Array.isArray(data.listings) && data.listings.length > 0) setBaseItems(data.listings); })
      .catch(() => undefined);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/market/listings', { signal: controller.signal, cache: 'no-store' })
      .then((response) => response.ok ? response.json() as Promise<PublicHealthMarketResponse> : Promise.reject(new Error('market unavailable')))
      .then((data) => {
        if (Array.isArray(data.listings) && data.listings.length > 0) setBaseItems(data.listings);
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === 'AbortError')) setBaseItems([...PUBLIC_HEALTH_MARKET_SEEDS]);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (mode !== 'operational') return;
    const controller = new AbortController();
    fetch('/api/v1/me/market-listings', { cache: 'no-store', signal: controller.signal, headers: { Accept: 'application/json' } })
      .then(async (response) => {
        const result = await response.json() as ApiSuccess<OwnerMarketWorkspace> | { error?: { message?: string } };
        if (!response.ok || !('data' in result)) throw new Error('market workspace unavailable');
        return result.data;
      })
      .then((workspace) => { setOwnerListings(workspace.listings); setOwnerState('ready'); })
      .catch((cause: unknown) => { if (!(cause instanceof DOMException && cause.name === 'AbortError')) setOwnerState('error'); });
    return () => controller.abort();
  }, [mode]);

  useEffect(() => {
    if (!openConversationOnLoad || !initialListingId) return;
    const timer = window.setTimeout(() => {
      if (mode === 'demo') {
        setNotice('برای شروع گفت‌وگوی واقعی ابتدا وارد حساب شوید؛ در پیش‌نمایش هیچ شماره یا پیامی ذخیره نمی‌شود.');
        return;
      }
      setConversationListingId(initialListingId);
      setConversationOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialListingId, mode, openConversationOnLoad]);

  const items = useMemo(() => [...customItems.filter((item) => item.kind === kind), ...baseItems.filter((item) => item.kind === kind)], [baseItems, customItems, kind]);
  const categories = useMemo(() => ['همه دسته‌ها', ...Array.from(new Set(items.map((item) => item.category)))], [items]);
  const filteredItems = useMemo(() => {
    const needle = normalize(query);
    return items.filter((item) => matchesIranLocationSelection(item.city, city) && (category === 'همه دسته‌ها' || item.category === category) && (!needle || normalize(`${item.title} ${item.category} ${item.seller} ${item.district}`).includes(needle)));
  }, [category, city, items, query]);
  const selected = filteredItems.find((item) => item.id === selectedId) ?? filteredItems[0];
  const selectedMapPoint = useMemo(() => selected?.kind === 'spaces' && selected.latitude && selected.longitude ? [{ id: selected.id, label: `${selected.city}، حوالی ${selected.district}`, latitude: selected.latitude, longitude: selected.longitude, radius: 850 }] : [], [selected]);
  const spaceMapPoints = useMemo(() => filteredItems.flatMap((item) => item.kind === 'spaces' && item.latitude && item.longitude ? [{ id: item.id, label: `${item.title} · ${item.city}، ${item.district}`, latitude: item.latitude, longitude: item.longitude, radius: 650 }] : []), [filteredItems]);

  function switchKind(next: HealthMarketKind) {
    setKind(next);
    setQuery('');
    setCity('همه شهرها');
    setCategory('همه دسته‌ها');
    setView('list');
    setSelectedId(next === 'equipment' ? equipmentItems[0].id : spaceItems[0].id);
    setNotice('');
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSelectedId(filteredItems[0]?.id ?? '');
  }

  function toggleSaved(id: string) {
    setSavedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function addDemoListing(listing: HealthMarketListing) {
    setCustomItems((current) => [listing, ...current]);
    setKind(listing.kind);
    setSelectedId(listing.id);
    setQuery('');
    setCity('همه شهرها');
    setCategory('همه دسته‌ها');
    setFormOpen(false);
    setNotice('آگهی نمایشی ساخته شد و تا زمان تازه‌سازی در ابتدای فهرست می‌ماند.');
  }

  function applyOperationalWorkspace(workspace: OwnerMarketWorkspace) {
    setOwnerListings(workspace.listings);
    setOwnerState('ready');
    setFormOpen(false);
    setResubmitTarget(undefined);
    setNotice('آگهی به‌صورت پایدار ثبت و برای بررسی ارسال شد؛ وضعیت آن در «آگهی‌های من» دیده می‌شود.');
    refreshPublicListings();
  }

  function statusLabel(status: OwnerMarketListingView['status']) {
    return status === 'pending_review' ? 'در انتظار بررسی' : status === 'active_verified' ? 'تأییدشده' : status === 'needs_correction' ? 'نیازمند اصلاح' : status === 'removed' ? 'رد یا مخفی‌شده' : status === 'closed' ? 'بسته‌شده' : 'پیش‌نویس';
  }

  return (
    <main className="health-market-page">
      <a className="skip-link" href="#health-market-content">پرش به محتوای بازار سلامت</a>
      <header className="market-header">
        <button className="market-back" type="button" onClick={onBack}><span className="market-back-icon"><UiIcon name="arrow-left" size={18} /></span> بازگشت به کاریابی</button>
        <div className="brand"><span className="brand-mark" aria-hidden="true">+</span><span>کاریابی سلامت</span></div>
        <div className="market-header-actions">{mode === 'operational' && <button type="button" onClick={() => { setConversationListingId(undefined); setConversationOpen(true); }}><UiIcon name="chat" size={18} />پیام‌های من</button>}<button className="primary-button compact" type="button" onClick={() => setFormOpen(true)}><UiIcon name="plus" size={18} />{copy[kind].action}</button></div>
      </header>

      <section id="health-market-content" className={`market-hero ${kind === 'spaces' ? 'spaces' : ''}`} tabIndex={-1}>
        <div><p>{copy[kind].eyebrow}</p><h1>{copy[kind].title}</h1><span>{copy[kind].lead}</span></div>
        <div className="market-kind-switch" aria-label="انتخاب بخش بازار"><button type="button" className={kind === 'equipment' ? 'active' : ''} aria-pressed={kind === 'equipment'} onClick={() => switchKind('equipment')}>تجهیزات پزشکی</button><button type="button" className={kind === 'spaces' ? 'active' : ''} aria-pressed={kind === 'spaces'} onClick={() => switchKind('spaces')}>فضاهای درمانی</button></div>
      </section>

      <div className="market-offer-note"><span aria-hidden="true">✓</span><p><strong>پایلوت فقط آگهی عرضه است</strong> درخواست خرید و «دنبال فضا هستم» پس از شکل‌گیری آگهی‌های کافی اضافه می‌شود.</p></div>

      {mode === 'operational' && <section className="market-owner-strip" aria-label="آگهی‌های بازار من"><div><strong>آگهی‌های من</strong><span>{ownerState === 'loading' ? 'در حال دریافت…' : ownerState === 'error' ? 'دریافت وضعیت ممکن نشد' : `${ownerListings.length.toLocaleString('fa-IR')} آگهی پایدار`}</span></div>{ownerListings.length > 0 && <div className="market-owner-list">{ownerListings.slice(0, 4).map((item) => <article key={item.id}><span className={item.status}>{statusLabel(item.status)}</span><div><strong>{item.title}</strong><small>{item.cityName} · {item.imageCount.toLocaleString('fa-IR')} تصویر · {item.documentCount.toLocaleString('fa-IR')} سند</small>{item.reviewReason && <p>{item.reviewReason}</p>}</div>{item.status === 'needs_correction' && <button type="button" onClick={() => { setKind(item.kind === 'space' ? 'spaces' : 'equipment'); setResubmitTarget({ id: item.id, expectedUpdatedAt: item.updatedAt }); setFormOpen(true); }}>ثبت نسخه اصلاح‌شده</button>}</article>)}</div>}</section>}

      <form className="market-search" onSubmit={submitSearch} aria-label={`جست‌وجوی ${copy[kind].title}`}>
        <label><span className="sr-only">عبارت جست‌وجو</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={copy[kind].search} /></label>
        <label><span className="sr-only">شهر</span><IranCitySearchInput value={city} onChange={setCity} /></label>
        <label><span className="sr-only">دسته</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
        <button className="primary-button" type="submit">جست‌وجو</button>
      </form>

      <section className="market-content" aria-label="نتایج بازار حرفه‌ای سلامت">
        <div className="market-list-column">
          <div className="market-results-head"><div><strong>{filteredItems.length.toLocaleString('fa-IR')} آگهی عرضه</strong><span>مرتب‌شده بر اساس تازگی</span></div>{kind === 'spaces' ? <div className="market-view-switch" aria-label="نوع نمایش فضاها"><button type="button" className={view === 'list' ? 'active' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>فهرست</button><button type="button" className={view === 'map' ? 'active' : ''} aria-pressed={view === 'map'} onClick={() => setView('map')}>نقشه</button></div> : <span className="market-separation-note">فروش و واگذاری</span>}</div>
          {filteredItems.length ? view === 'map' && kind === 'spaces' ? (spaceMapPoints.length ? <div className="market-map-view"><RealMap points={spaceMapPoints} selectedId={selected?.id} onSelect={setSelectedId} ariaLabel="نقشه محدوده تقریبی فضاهای درمانی" /></div> : <div className="market-empty compact"><span>◉</span><h2>موقعیتی برای نمایش نیست</h2><p>آگهی‌های این نتیجه محدوده تقریبی عمومی ندارند.</p><button type="button" onClick={() => setView('list')}>مشاهده فهرست</button></div>) : <div className="market-list">{filteredItems.map((item) => <button key={item.id} type="button" className={`market-listing-card ${selected?.id === item.id ? 'selected' : ''}`} aria-pressed={selected?.id === item.id} onClick={() => setSelectedId(item.id)}><span className={`market-listing-art ${item.kind}`}>{item.glyph}</span><span className="market-listing-copy"><span className="market-card-badges"><b className={item.verified ? 'checked' : 'unchecked'}>{item.verified ? 'آگهی بررسی‌شده' : 'در انتظار بررسی'}</b>{item.fresh && <b className="new">جدید</b>}</span><strong>{item.title}</strong><small>{item.seller}</small><span>{item.city}، {item.district} · {item.condition}</span><em>{item.price}</em></span></button>)}</div> : <div className="market-empty"><span>⌕</span><h2>{copy[kind].empty}</h2><p>شهر، دسته یا عبارت جست‌وجو را کمی گسترده‌تر کنید.</p><button type="button" onClick={() => { setQuery(''); setCity('همه شهرها'); setCategory('همه دسته‌ها'); }}>پاک‌کردن فیلترها</button></div>}
        </div>

        {selected && <article className="market-detail">
          <div className="market-detail-top"><span className={`market-listing-art ${selected.kind}`}>{selected.glyph}</span><div className="market-detail-top-actions"><a href={`/market/${encodeURIComponent(selected.id)}`}>صفحه مستقل</a><button type="button" className={savedIds.includes(selected.id) ? 'saved' : ''} aria-pressed={savedIds.includes(selected.id)} onClick={() => toggleSaved(selected.id)} aria-label="ذخیره آگهی">{savedIds.includes(selected.id) ? '★ ذخیره شد' : '☆ ذخیره'}</button></div></div>
          <div className="market-card-badges"><b className={selected.verified ? 'checked' : 'unchecked'}>{selected.verified ? 'هویت آگهی‌دهنده بررسی‌شده' : 'ادعاها هنوز بررسی نشده'}</b>{selected.fresh && <b className="new">جدید</b>}</div>
          <h2>{selected.title}</h2><p className="market-detail-seller">{selected.seller} · {selected.city}، {selected.district}</p><strong className="market-detail-price">{selected.price}</strong>
          <p className="market-detail-summary">{selected.summary}</p>
          <dl className="market-detail-facts">{selected.facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          {selected.kind === 'spaces' && selectedMapPoint.length > 0 && <section className="market-space-map"><div><strong>محدوده تقریبی فضا</strong><span>نشانی دقیق پس از شروع گفت‌وگو و با انتخاب آگهی‌دهنده</span></div><RealMap points={selectedMapPoint} selectedId={selected.id} compact ariaLabel={`نقشه تقریبی ${selected.title} در ${selected.district}`} /></section>}
          <div className="market-safety-note"><span>!</span><p><strong>بررسی پیش از توافق</strong>{selected.kind === 'equipment' ? ' سلامت، اصالت، سرویس و مالکیت دستگاه را حضوری بررسی کنید.' : ' کاربری، مجوز، سند و شرایط قرارداد را از مراجع مرتبط بررسی کنید.'}</p></div>
          <div className="market-detail-actions"><button className="primary-button" type="button" onClick={() => { if (mode === 'demo') setNotice('گفت‌وگوی این نسخه نمایشی واقعی نیست و هیچ شماره یا پیامی ذخیره نمی‌شود.'); else { setConversationListingId(selected.id); setConversationOpen(true); } }}>شروع گفت‌وگوی داخلی</button><button type="button" onClick={() => setReportListing(selected)}>گزارش آگهی</button></div>
        </article>}
      </section>

      <section className="market-boundary"><strong>نیازمندی تخصصی، نه فروشگاه آنلاین</strong><p>پرداخت، ارسال کالا، قرارداد ملک یا تضمین معامله داخل سایت انجام نمی‌شود.</p></section>
      {formOpen && <HealthMarketListingForm kind={kind} mode={mode} resubmitTarget={resubmitTarget} onClose={() => { setFormOpen(false); setResubmitTarget(undefined); }} onSubmit={addDemoListing} onOperationalComplete={applyOperationalWorkspace} />}
      {conversationOpen && mode === 'operational' && <MarketConversationPanel initialListingId={conversationListingId} onClose={() => { setConversationOpen(false); setConversationListingId(undefined); }} />}
      {reportListing && <MarketListingReportDialog listingId={reportListing.id} listingKind={reportListing.kind} title={reportListing.title} mode={mode} onClose={() => setReportListing(null)} onSubmitted={setNotice} />}
      {notice && <div className="demo-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')} aria-label="بستن پیام">×</button></div>}
    </main>
  );
}
