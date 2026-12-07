'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import { Download, Share, X } from 'lucide-react';
import styles from './InstallPrompt.module.css';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
const SNOOZE = 'vouxa-install-snooze';
const WAIT = 45_000;

export function InstallPrompt() {
  const pathname = usePathname();
  const pending = useRef<InstallEvent | null>(null);
  const [available, setAvailable] = useState(false);
  const [ios, setIos] = useState(false);
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const detectPlatform = window.setTimeout(() => setIos(apple), 0);
    const onPrompt = (event: Event) => { event.preventDefault(); pending.current = event as InstallEvent; setAvailable(true); };
    const installed = () => { pending.current = null; setAvailable(false); setVisible(false); setDismissed(true); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', installed);
    if ('serviceWorker' in navigator && window.isSecureContext && process.env.NODE_ENV === 'production') {
      void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
    }
    return () => { window.clearTimeout(detectPlatform); window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', installed); };
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let shown = false;
    const screen = window.matchMedia('(max-width: 850px)');
    const standalone = window.matchMedia('(display-mode: standalone)');
    const blocked = () => dismissed || (!available && !ios) || !window.isSecureContext || !screen.matches || standalone.matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone || document.hidden || !!document.fullscreenElement ||
      /^\/(admin|auth|watch|watch-party)(\/|$)/.test(pathname) ||
      !!document.querySelector('[data-vouxa-player], [aria-label="Viewer selection"], dialog[open], [aria-label="Profile and navigation"]');
    const check = () => {
      let snoozed = false;
      try { snoozed = Number(localStorage.getItem(SNOOZE)) > Date.now(); } catch { /* In-memory dismissal still works. */ }
      if (blocked() || snoozed) {
        clearTimeout(timer); timer = undefined; shown = false; setVisible(false); return;
      }
      if (!timer && !shown) timer = setTimeout(() => {
        timer = undefined;
        if (!blocked()) { shown = true; setVisible(true); }
      }, WAIT);
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'data-vouxa-player'] });
    document.addEventListener('visibilitychange', check);
    document.addEventListener('fullscreenchange', check);
    screen.addEventListener('change', check);
    standalone.addEventListener('change', check);
    check();
    return () => { clearTimeout(timer); observer.disconnect(); document.removeEventListener('visibilitychange', check); document.removeEventListener('fullscreenchange', check); screen.removeEventListener('change', check); standalone.removeEventListener('change', check); };
  }, [pathname, available, ios, dismissed]);

  const dismiss = () => {
    setVisible(false); setDismissed(true);
    try { localStorage.setItem(SNOOZE, String(Date.now() + 7 * 86400_000)); } catch { /* Optional persistence. */ }
  };
  const install = async () => {
    const event = pending.current;
    if (!event || busy || document.querySelector('[data-vouxa-player]')) return;
    setBusy(true); setError('');
    try {
      await event.prompt();
      const result = await event.userChoice;
      pending.current = null; setAvailable(false);
      if (result.outcome === 'accepted') { setVisible(false); setDismissed(true); } else dismiss();
    } catch { pending.current = null; setAvailable(false); setError('Use your browser menu to install Vouxa, or try again on your next visit.'); }
    finally { setBusy(false); }
  };
  if (!visible) return null;
  return <aside className={styles.prompt} aria-label="Install Vouxa app">
    <button className={styles.close} onClick={dismiss} aria-label="Dismiss install invitation"><X size={18} /></button>
    <div className={styles.heading}><Image src="/pwa/icon-192.png" width={48} height={48} alt="" /><div><h2>Vouxa, one tap away</h2><p>Add Vouxa to your home screen.</p></div></div>
    {ios ? <p className={styles.instructions}><Share size={16} />Open the Share menu, choose <strong>Add to Home Screen</strong>, then tap Add. If unavailable, open Vouxa in Safari.</p> : <p className={styles.instructions}>Open your movies and profiles straight from your phone.</p>}
    {error && <p role="status" className={styles.instructions}>{error}</p>}
    <div className={styles.actions}><button onClick={dismiss}>Not now</button>{ios ? <button className={styles.install} onClick={dismiss}>Got it</button> : <button className={styles.install} onClick={() => void install()} disabled={busy || !available}><Download size={16} />{busy ? 'Opening…' : 'Install app'}</button>}</div>
  </aside>;
}
