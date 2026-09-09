import type { Metadata, Viewport } from 'next';
import PwaRegister from './pwa-register';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'کاریابی سلامت | فرصت‌های شغلی علوم پزشکی',
    template: '%s | کاریابی سلامت',
  },
  description:
    'فرصت‌های شغلی معتبر برای پرستاران، پزشکان و پیراپزشکان در سراسر ایران.',
  manifest: '/manifest.webmanifest',
  applicationName: 'کاریابی سلامت',
  appleWebApp: { capable: true, title: 'کاریابی سلامت', statusBarStyle: 'default' },
  icons: {
    icon: [{ url: '/favicon-32.png', sizes: '32x32', type: 'image/png' }],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light',
  themeColor: '#246BCE',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}<PwaRegister /></body>
    </html>
  );
}
