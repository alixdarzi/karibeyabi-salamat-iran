import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'کاریابی سلامت',
    short_name: 'کاریابی سلامت',
    description: 'جست‌وجوی فرصت‌های شغلی علوم پزشکی و شناخت مراکز درمانی در سراسر ایران.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#F6FBFF',
    theme_color: '#246BCE',
    lang: 'fa',
    dir: 'rtl',
    prefer_related_applications: false,
    categories: ['medical', 'business', 'productivity'],
    icons: [
      { src: '/pwa-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'فرصت‌های شغلی', short_name: 'فرصت‌ها', description: 'مشاهده فرصت‌های شغلی فعال', url: '/#jobs', icons: [{ src: '/pwa-icon-192.png', sizes: '192x192', type: 'image/png' }] },
      { name: 'برای کارفرمایان', short_name: 'کارفرمایان', description: 'ثبت آگهی و مشاهده مسیر کارفرما', url: '/#employers', icons: [{ src: '/pwa-icon-192.png', sizes: '192x192', type: 'image/png' }] },
    ],
  };
}
