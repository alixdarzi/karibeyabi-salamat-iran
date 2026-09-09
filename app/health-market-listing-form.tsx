'use client';

import { useMemo, useState } from 'react';
import RealMap from './real-map';
import { IranLocationFields } from './iran-location-fields';
import useModalFocus from './use-modal-focus';
import type { HealthMarketKind, HealthMarketListing } from './health-market';
import type { ApiSuccess } from '../lib/contracts/api-v1';
import type { CreateMarketListingBody, OwnerMarketWorkspace } from '../lib/contracts/market-operations';
import { findIranCityByName, getIranCityCenter, hasKnownIranCityCenter } from '../lib/reference/iran-locations';

type MarketListingFormProps = {
  kind: HealthMarketKind;
  onClose: () => void;
  onSubmit: (listing: HealthMarketListing) => void;
  mode: 'demo' | 'operational';
  onOperationalComplete: (workspace: OwnerMarketWorkspace) => void;
  resubmitTarget?: { id: string; expectedUpdatedAt: string };
};

type FormData = {
  title: string;
  category: string;
  sellerType: string;
  cityId: string;
  city: string;
  district: string;
  description: string;
  priceMode: string;
  price: string;
  brand: string;
  model: string;
  condition: string;
  manufactureYear: string;
  serviceStatus: string;
  warranty: string;
  documents: string;
  spaceType: string;
  transferType: string;
  area: string;
  rooms: string;
  deposit: string;
  rent: string;
  claimedUse: string;
  elevator: boolean;
  parking: boolean;
  accessible: boolean;
  showApproximateLocation: boolean;
  latitude: number;
  longitude: number;
  imageCount: number;
};

const equipmentCategories = ['تصویربرداری', 'تجهیزات بیمارستانی', 'دندان‌پزشکی', 'آزمایشگاه', 'توان‌بخشی', 'ملزومات مصرفی'];
const spaceCategories = ['مطب', 'اتاق مطب', 'کلینیک', 'آزمایشگاه', 'داروخانه', 'توان‌بخشی'];
async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

async function uploadMarketFile(file: File, purpose: 'market_listing_image' | 'market_listing_document'): Promise<string> {
  const ticketResponse = await fetch('/api/v1/private-files/upload-tickets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ purpose, filename: file.name, contentType: file.type, sizeBytes: file.size, sha256: await sha256Hex(file) }),
  });
  const ticketResult = await ticketResponse.json() as ApiSuccess<{ fileId: string; uploadUrl: string }> | { error?: { message?: string } };
  if (!ticketResponse.ok || !('data' in ticketResult)) throw new Error('error' in ticketResult ? ticketResult.error?.message : 'ساخت بلیت بارگذاری ممکن نشد.');
  const uploadResponse = await fetch(ticketResult.data.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
  const uploadResult = await uploadResponse.json() as ApiSuccess<{ fileId: string }> | { error?: { message?: string } };
  if (!uploadResponse.ok || !('data' in uploadResult)) throw new Error('error' in uploadResult ? uploadResult.error?.message : 'بارگذاری فایل ممکن نشد.');
  return uploadResult.data.fileId;
}

function initialData(kind: HealthMarketKind): FormData {
  const tehran = findIranCityByName('تهران');
  const [latitude, longitude] = getIranCityCenter('تهران');
  return {
    title: '', category: '', sellerType: kind === 'equipment' ? 'مرکز درمانی' : 'مالک مستقیم', cityId: tehran?.id ?? 'tehran', city: 'تهران', district: '', description: '', priceMode: 'توافقی', price: '',
    brand: '', model: '', condition: 'کارکرده سالم', manufactureYear: '', serviceStatus: '', warranty: '', documents: '',
    spaceType: 'مطب', transferType: 'اجاره', area: '', rooms: '', deposit: '', rent: '', claimedUse: '', elevator: false, parking: false, accessible: false,
    showApproximateLocation: kind === 'spaces', latitude, longitude, imageCount: 0,
  };
}

export default function HealthMarketListingForm({ kind, onClose, onSubmit, mode, onOperationalComplete, resubmitTarget }: MarketListingFormProps) {
  const [data, setData] = useState<FormData>(() => initialData(kind));
  const [error, setError] = useState('');
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [documentFiles, setDocumentFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const dialogRef = useModalFocus<HTMLElement>(onClose);
  const isEquipment = kind === 'equipment';
  const requiresCommercialIdentity = isEquipment && data.category !== 'ملزومات مصرفی';
  const mapStartsAtSelectedCity = hasKnownIranCityCenter(data.city);
  const mapPoint = useMemo(() => [{ id: 'market-location', label: `${data.city}، حوالی ${data.district || 'محدوده انتخابی'}`, latitude: data.latitude, longitude: data.longitude, radius: 850 }], [data.city, data.district, data.latitude, data.longitude]);

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setData((current) => ({ ...current, [key]: value }));
    setError('');
  }

  function updateCity(city: string, cityId = findIranCityByName(city)?.id ?? '') {
    const [latitude, longitude] = getIranCityCenter(city);
    setData((current) => ({ ...current, cityId, city, latitude, longitude }));
    setError('');
  }

  function validate() {
    if (data.title.trim().length < 6 || !data.category || !data.city || !data.cityId) return 'عنوان حداقل شش‌نویسه‌ای، دسته، استان و شهر را کامل کنید.';
    if (isEquipment && !data.condition) return 'وضعیت کالا را مشخص کنید.';
    if (requiresCommercialIdentity && (!data.brand.trim() || !data.model.trim())) return 'برای این نوع دستگاه، برند و مدل را کامل کنید.';
    if (!isEquipment && (!data.area || !data.transferType)) return 'نوع واگذاری و متراژ فضا را کامل کنید.';
    if (data.description.trim().length < 30) return 'شرح آگهی را با حداقل ۳۰ نویسه بنویسید.';
    if (data.priceMode !== 'توافقی' && !data.price.trim() && isEquipment) return 'مبلغ موردنظر را وارد کنید یا قیمت را توافقی بگذارید.';
    if (data.imageCount < 1) return 'حداقل یک تصویر واقعی برای آگهی انتخاب کنید.';
    return '';
  }

  async function finish() {
    const message = validate();
    if (message) { setError(message); return; }
    const id = `${kind}-${Date.now()}`;
    const price = isEquipment ? (data.priceMode === 'توافقی' ? 'قیمت توافقی' : `${data.price} تومان`) : data.transferType === 'فروش' ? (data.rent ? `${data.rent} تومان` : 'قیمت توافقی') : `${data.deposit || 'ودیعه توافقی'} · ${data.rent || 'اجاره توافقی'}`;
    const listing: HealthMarketListing = {
      id, kind, title: data.title.trim(), category: data.category, seller: data.sellerType, city: data.city, district: data.district.trim() || 'محدوده شهر',
      condition: isEquipment ? data.condition : data.transferType, price, verified: false, fresh: true, glyph: isEquipment ? 'NEW' : 'SPACE', summary: data.description.trim(),
      facts: isEquipment ? [['برند و مدل', `${data.brand || 'بدون برند'} ${data.model || 'عمومی'}`.trim()], ['سال ساخت', data.manufactureYear || 'اعلام نشده'], ['وضعیت سرویس', data.serviceStatus || 'نیازمند بررسی'], ['گارانتی و مدارک', [data.warranty, data.documents].filter(Boolean).join(' · ') || 'اعلام نشده']] : [['متراژ', `${data.area} متر`], ['تعداد اتاق', data.rooms || 'اعلام نشده'], ['امکانات', [data.elevator && 'آسانسور', data.parking && 'پارکینگ', data.accessible && 'دسترسی مناسب'].filter(Boolean).join(' · ') || 'اعلام نشده'], ['کاربری ادعاشده', data.claimedUse || 'نیازمند بررسی']],
      latitude: !isEquipment && data.showApproximateLocation ? data.latitude : undefined,
      longitude: !isEquipment && data.showApproximateLocation ? data.longitude : undefined,
    };
    if (mode === 'demo') {
      onSubmit(listing);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const imageFileIds: string[] = [];
      for (const file of imageFiles) imageFileIds.push(await uploadMarketFile(file, 'market_listing_image'));
      const documentFileIds: string[] = [];
      for (const file of documentFiles) documentFileIds.push(await uploadMarketFile(file, 'market_listing_document'));
      const equipmentCondition = data.condition === 'نو' ? 'new' : data.condition === 'بازسازی‌شده' ? 'refurbished' : data.condition === 'نیازمند تعمیر' ? 'needs_repair' : 'used';
      const transferType = data.transferType === 'اجاره' ? 'rent' : data.transferType === 'رهن و اجاره' ? 'deposit_and_rent' : data.transferType === 'فروش' ? 'sale' : data.transferType === 'اشتراک فضا' ? 'shared' : 'equipped_transfer';
      const priceMode = isEquipment
        ? data.priceMode === 'توافقی' ? 'negotiable' : data.priceMode === 'بازه قیمت' ? 'range' : 'fixed'
        : data.transferType === 'فروش' ? data.rent.trim() ? 'fixed' : 'negotiable' : 'rent';
      const spacePriceText = data.transferType === 'فروش'
        ? data.rent.trim() ? `${data.rent.trim()} تومان` : undefined
        : `${data.deposit || 'ودیعه توافقی'} · ${data.rent || 'اجاره توافقی'}`;
      const body: CreateMarketListingBody = {
        kind: isEquipment ? 'equipment' : 'space',
        title: data.title.trim(),
        category: data.category,
        sellerType: data.sellerType,
        cityId: data.cityId,
        cityName: data.city,
        ...(data.district.trim() ? { district: data.district.trim() } : {}),
        description: data.description.trim(),
        priceMode,
        ...(priceMode === 'negotiable' ? {} : { priceText: isEquipment ? `${data.price} تومان` : spacePriceText }),
        showApproximateLocation: !isEquipment && data.showApproximateLocation,
        ...(!isEquipment && data.showApproximateLocation ? { publicLatitude: data.latitude, publicLongitude: data.longitude } : {}),
        imageFileIds,
        documentFileIds,
        ...(isEquipment ? { equipment: {
          brand: data.brand.trim() || 'بدون برند', model: data.model.trim() || 'عمومی', condition: equipmentCondition,
          ...(data.manufactureYear ? { manufactureYear: Number(data.manufactureYear.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))) } : {}),
          ...(data.serviceStatus.trim() ? { serviceStatus: data.serviceStatus.trim() } : {}),
          ...(data.warranty.trim() ? { warranty: data.warranty.trim() } : {}),
          ...(data.documents.trim() ? { documentsSummary: data.documents.trim() } : {}),
        } } : { space: {
          spaceType: data.spaceType, transferType, areaSquareMeters: Number(data.area),
          ...(data.rooms ? { rooms: Number(data.rooms) } : {}),
          ...(data.claimedUse.trim() ? { claimedUse: data.claimedUse.trim() } : {}),
          elevator: data.elevator, parking: data.parking, accessible: data.accessible,
        } }),
      };
      const response = await fetch(resubmitTarget ? `/api/v1/me/market-listings/${encodeURIComponent(resubmitTarget.id)}` : '/api/v1/me/market-listings', {
        method: resubmitTarget ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(resubmitTarget ? { ...body, expectedUpdatedAt: resubmitTarget.expectedUpdatedAt } : body),
      });
      const result = await response.json() as ApiSuccess<OwnerMarketWorkspace> | { error?: { message?: string } };
      if (!response.ok || !('data' in result)) throw new Error('error' in result ? result.error?.message : 'ثبت آگهی بازار ممکن نشد.');
      onOperationalComplete(result.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت آگهی بازار ممکن نشد.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="market-form-overlay" role="presentation">
      <section ref={dialogRef} className="market-listing-form" role="dialog" aria-modal="true" aria-labelledby="market-form-title" tabIndex={-1}>
        <header><div><p>نیازمندی سلامت · فقط آگهی عرضه</p><h2 id="market-form-title">{resubmitTarget ? 'اصلاح و ارسال دوباره آگهی' : isEquipment ? 'ثبت آگهی تجهیزات پزشکی' : 'ثبت آگهی فضای درمانی'}</h2><span>موارد ضروری را بنویسید؛ جزئیات تکمیلی اختیاری‌اند.</span></div><button type="button" onClick={onClose} aria-label="بستن فرم">×</button></header>

        <div className="market-form-body compact">
          <div className="market-form-supply-note"><span aria-hidden="true">✓</span><p><strong>{isEquipment ? 'برای فروش یا واگذاری تجهیزات' : 'برای اجاره، فروش یا اشتراک فضا'}</strong> این فرم برای درخواست خرید یا جست‌وجوی فضا نیست.</p></div>

          <section className="market-form-section" aria-labelledby="market-main-fields"><div className="market-form-section-head"><div><span>ضروری</span><h3 id="market-main-fields">اطلاعات اصلی آگهی</h3></div><p>همین اطلاعات برای انتشار یک آگهی روشن کافی است.</p></div><div className="market-form-grid two"><label><span>دسته <b>اجباری</b></span><select value={data.category} onChange={(event) => update('category', event.target.value)}><option value="">انتخاب دسته</option>{(isEquipment ? equipmentCategories : spaceCategories).map((item) => <option key={item}>{item}</option>)}</select></label><label><span>عنوان آگهی <b>اجباری</b></span><input value={data.title} onChange={(event) => update('title', event.target.value)} placeholder={isEquipment ? 'مثلاً دستگاه سونوگرافی پرتابل' : 'مثلاً اتاق مجهز در کلینیک پزشکی'} /></label><IranLocationFields city={data.city} onCityChange={(city, option) => updateCity(city, option?.id)} required /><label><span>نوع آگهی‌دهنده</span><select value={data.sellerType} onChange={(event) => update('sellerType', event.target.value)}>{(isEquipment ? ['مرکز درمانی', 'شرکت تأمین‌کننده', 'فروشنده حقیقی'] : ['مالک مستقیم', 'مرکز درمانی', 'شرکت']).map((item) => <option key={item}>{item}</option>)}</select></label>{!isEquipment && <label className="market-form-wide"><span>محله</span><input value={data.district} onChange={(event) => update('district', event.target.value)} placeholder="اختیاری؛ مثلاً یوسف‌آباد" /></label>}</div></section>

          <section className="market-form-section" aria-labelledby="market-offer-fields"><div className="market-form-section-head"><div><span>شرایط عرضه</span><h3 id="market-offer-fields">وضعیت و قیمت</h3></div><p>قیمت می‌تواند عددی یا توافقی باشد.</p></div><div className="market-form-grid two">{isEquipment ? <><label><span>وضعیت <b>اجباری</b></span><select value={data.condition} onChange={(event) => update('condition', event.target.value)}><option>نو</option><option>بازسازی‌شده</option><option>کارکرده سالم</option><option>نیازمند تعمیر</option></select></label><label><span>روش قیمت‌گذاری</span><select value={data.priceMode} onChange={(event) => update('priceMode', event.target.value)}><option>توافقی</option><option>قیمت ثابت</option><option>بازه قیمت</option></select></label>{data.priceMode !== 'توافقی' && <label className="market-form-wide"><span>مبلغ یا بازه قیمت <b>اجباری</b></span><input value={data.price} onChange={(event) => update('price', event.target.value)} placeholder="مثلاً ۱٬۸۵۰٬۰۰۰٬۰۰۰" /></label>}{requiresCommercialIdentity && <><label><span>برند <b>اجباری برای دستگاه</b></span><input value={data.brand} onChange={(event) => update('brand', event.target.value)} placeholder="مثلاً Mindray" /></label><label><span>مدل <b>اجباری برای دستگاه</b></span><input value={data.model} onChange={(event) => update('model', event.target.value)} placeholder="مثلاً DP-50" /></label></>}</> : <><label><span>نوع واگذاری <b>اجباری</b></span><select value={data.transferType} onChange={(event) => update('transferType', event.target.value)}><option>اجاره</option><option>رهن و اجاره</option><option>فروش</option><option>اشتراک فضا</option><option>واگذاری تجهیزشده</option></select></label><label><span>متراژ <b>اجباری</b></span><input type="number" min="1" value={data.area} onChange={(event) => update('area', event.target.value)} placeholder="متر مربع" /></label>{data.transferType === 'فروش' ? <label className="market-form-wide"><span>قیمت فروش</span><input value={data.rent} onChange={(event) => update('rent', event.target.value)} placeholder="خالی بگذارید تا توافقی نمایش داده شود" /></label> : <><label><span>ودیعه</span><input value={data.deposit} onChange={(event) => update('deposit', event.target.value)} placeholder="مثلاً ۵۰۰ میلیون تومان" /></label><label><span>اجاره</span><input value={data.rent} onChange={(event) => update('rent', event.target.value)} placeholder="مثلاً ماهانه ۴۵ میلیون تومان" /></label></>}</>}</div></section>

          <section className="market-form-section" aria-labelledby="market-description-fields"><div className="market-form-section-head"><div><span>محتوا</span><h3 id="market-description-fields">توضیحات و تصویر</h3></div><p>توضیحات آزاد است؛ تصویر واقعی اعتماد و مقایسه را آسان می‌کند.</p></div><div className="market-form-grid"><label><span>شرح آگهی <b>اجباری</b></span><textarea value={data.description} onChange={(event) => update('description', event.target.value)} placeholder={isEquipment ? 'وضعیت، سابقه استفاده، امکان تست و شرایط بازدید را روشن بنویسید.' : 'شرایط استفاده، امکانات، روزها یا شیفت‌های قابل واگذاری را روشن بنویسید.'} /></label><label className="market-file-field"><span>تصاویر آگهی <b>حداقل یک تصویر</b><small>{mode === 'operational' ? 'خصوصی تا تأیید · JPEG، PNG یا WebP · حداکثر ۱۰ تصویر' : 'نمایشی · حداکثر ۱۰ تصویر'}</small></span><input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { const files = Array.from(event.target.files ?? []).slice(0, 10); setImageFiles(files); update('imageCount', files.length); }} /><b>{data.imageCount ? `${data.imageCount.toLocaleString('fa-IR')} تصویر انتخاب شد` : 'انتخاب تصویر'}</b></label></div></section>

          <details className="market-optional-details"><summary><span><strong>مشخصات بیشتر</strong><small>{isEquipment ? 'سال ساخت، سرویس، گارانتی و مدارک' : 'اتاق‌ها، امکانات، کاربری و محدوده تقریبی'}</small></span><b aria-hidden="true">＋</b></summary><div className="market-optional-body">{isEquipment ? <div className="market-form-grid two">{!requiresCommercialIdentity && <><label><span>برند</span><input value={data.brand} onChange={(event) => update('brand', event.target.value)} placeholder="اختیاری" /></label><label><span>مدل یا کد محصول</span><input value={data.model} onChange={(event) => update('model', event.target.value)} placeholder="اختیاری" /></label></>}<label><span>سال ساخت</span><input inputMode="numeric" value={data.manufactureYear} onChange={(event) => update('manufactureYear', event.target.value)} placeholder="مثلاً ۲۰۲۱" /></label><label><span>وضعیت سرویس</span><input value={data.serviceStatus} onChange={(event) => update('serviceStatus', event.target.value)} placeholder="آخرین سرویس و وضعیت فعلی" /></label><label><span>گارانتی</span><input value={data.warranty} onChange={(event) => update('warranty', event.target.value)} placeholder="مثلاً ۶ ماه" /></label><label><span>مدارک موجود</span><input value={data.documents} onChange={(event) => update('documents', event.target.value)} placeholder="فاکتور یا سابقه سرویس" /></label></div> : <><div className="market-form-grid two"><label><span>تعداد اتاق</span><input type="number" min="0" value={data.rooms} onChange={(event) => update('rooms', event.target.value)} /></label><label><span>کاربری یا مجوز ادعایی</span><input value={data.claimedUse} onChange={(event) => update('claimedUse', event.target.value)} placeholder="تا زمان بررسی، تأییدنشده است" /></label></div><div className="market-feature-checks"><label><input type="checkbox" checked={data.elevator} onChange={(event) => update('elevator', event.target.checked)} /> آسانسور</label><label><input type="checkbox" checked={data.parking} onChange={(event) => update('parking', event.target.checked)} /> پارکینگ</label><label><input type="checkbox" checked={data.accessible} onChange={(event) => update('accessible', event.target.checked)} /> دسترسی مناسب</label></div><label className="market-map-toggle"><input type="checkbox" checked={data.showApproximateLocation} onChange={(event) => update('showApproximateLocation', event.target.checked)} /><span><strong>نمایش محدوده تقریبی</strong><small>نشانی دقیق در نقشه عمومی قرار نمی‌گیرد.</small></span></label>{data.showApproximateLocation && <RealMap points={mapPoint} selectedId="market-location" compact onLocationChange={(latitude, longitude) => setData((current) => ({ ...current, latitude, longitude }))} ariaLabel="انتخاب محدوده تقریبی فضای درمانی" className="market-form-map" />}</>}<label className="market-file-field market-form-wide"><span>اسناد اختیاری <small>{mode === 'operational' ? 'فاکتور، سابقه سرویس، مالکیت یا کاربری · حداکثر ۵ فایل' : 'در حالت نمایشی بارگذاری نمی‌شود'}</small></span><input type="file" accept="application/pdf,image/jpeg,image/png" multiple onChange={(event) => setDocumentFiles(Array.from(event.target.files ?? []).slice(0, 5))} /><b>{documentFiles.length ? `${documentFiles.length.toLocaleString('fa-IR')} سند انتخاب شد` : 'افزودن سند اختیاری'}</b></label></div></details>

          {!isEquipment && data.showApproximateLocation && !mapStartsAtSelectedCity && <p className="market-location-guidance">برای این شهر، نقشه از نمای ایران باز می‌شود؛ پیش از ثبت، محدوده درست را روی نقشه انتخاب کنید.</p>}
          <div className="market-form-review"><strong>پیش از انتشار بررسی می‌شود</strong><p>آگهی ابتدا با نشان «در انتظار بررسی» ثبت می‌شود. ادعای مجوز، اصالت، سلامت فنی یا کاربری تا تأیید مدیر قطعی نیست.</p></div>
          {error && <div className="market-form-error" role="alert">{error}</div>}
          <footer className="market-form-actions simple"><button type="button" onClick={onClose} disabled={submitting}>انصراف</button><button className="primary-button" type="button" disabled={submitting} onClick={() => void finish()}>{submitting ? 'در حال بارگذاری و ثبت…' : mode === 'operational' ? resubmitTarget ? 'ارسال دوباره برای بررسی' : 'ثبت و ارسال برای بررسی' : 'ثبت نمایشی آگهی'}</button></footer>
        </div>
      </section>
    </div>
  );
}
