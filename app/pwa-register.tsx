'use client';

import { useEffect, useState } from 'react';

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
};

function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
}

export default function PwaRegister() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register('/sw.js', { scope: '/' });

    function handleInstallPrompt(event: Event) {
      event.preventDefault();
      if (isStandalone()) return;
      setInstallPrompt(event as InstallPromptEvent);
      setVisible(true);
    }

    function handleInstalled() {
      setVisible(false);
      setInstallPrompt(null);
    }

    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setVisible(false);
    setInstallPrompt(null);
  }

  if (!visible || !installPrompt) return null;
  return (
    <aside className="pwa-install-prompt" aria-label="نصب کاریابی سلامت">
      <span className="pwa-install-mark" aria-hidden="true">+</span>
      <div><strong>کاریابی سلامت را نصب کنید</strong><p>دسترسی سریع‌تر از صفحه اصلی دستگاه</p></div>
      <button className="pwa-install-action" type="button" onClick={install}>نصب</button>
      <button className="pwa-install-close" type="button" onClick={() => setVisible(false)} aria-label="بستن پیشنهاد نصب">×</button>
    </aside>
  );
}
