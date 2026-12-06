/**
 * Customers who scanned the shop's QR / NFC tag. Polls the server every 30 seconds while the app is open
 * (and right away when the tab comes back into view) and shows a phone notification for new ones.
 * Only in a logged-in shop: the demo has no server.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface JoinRequest {
  id: string;
  name: string;
  phone: string;
  email: string;
  marketing_opt_in: boolean;
  amount_paise: number | null;
  note: string;
  created_at: string;
}

const POLL_MS = 30_000;

export function useJoins(enabled: boolean) {
  const [joins, setJoins] = useState<JoinRequest[]>([]);
  const [fresh, setFresh] = useState<JoinRequest | null>(null);
  const seen = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      const r = await fetch('/api/shop/joins', { credentials: 'include' });
      if (!r.ok) return;
      const list = ((await r.json()).joins ?? []) as JoinRequest[];
      setJoins(list);
      const first = seen.current === null;
      const prev = seen.current ?? new Set<string>();
      const added = list.filter((j) => !prev.has(j.id));
      seen.current = new Set(list.map((j) => j.id));
      if (!first && added.length) {
        setFresh(added[0]);
        notify(added.length === 1 ? `${added[0].name} ne khata khola` : `${added.length} naye grahak ne khata khola`);
      }
    } catch {
      // offline: try again on the next tick
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    load();
    const t = window.setInterval(() => document.visibilityState === 'visible' && load(), POLL_MS);
    const onVis = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [enabled, load]);

  const done = useCallback(async (ids: string[]) => {
    setJoins((l) => l.filter((j) => !ids.includes(j.id)));
    try {
      await fetch('/api/shop/joins/done', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
    } catch {
      // stays on the server; it will show again on the next load
    }
  }, []);

  return { joins, fresh, clearFresh: () => setFresh(null), done, reload: load };
}

function notify(text: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const body = `${text}. Rashi likhne ke liye kholein.`;
  const opts = { body, icon: '/icon.svg', tag: 'ds-join' };
  // Android Chrome only shows notifications through the service worker.
  const viaSw = navigator.serviceWorker?.getRegistration?.().then((reg) => {
    if (!reg) throw new Error('no sw');
    return reg.showNotification('Dukaan Saathi', opts);
  });
  (viaSw ?? Promise.reject()).catch(() => {
    try {
      new Notification('Dukaan Saathi', opts);
    } catch {
      // not allowed here
    }
  });
}

export async function askNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}
