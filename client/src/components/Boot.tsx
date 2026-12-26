'use client';
import { useEffect, useState } from 'react';
import { howOut, outcome } from '@/lib/derive';
import { store, useLive } from '@/lib/store';
import { renewAlerts } from '@/lib/push';
import { onToast } from '@/lib/toast';

/** Starts the match connection once for the whole site, registers the offline worker, and speaks key moments to screen readers. */
export function Boot() {
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const event = useLive(l => l.lastEvent);

  useEffect(() => {
    store.start();
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') navigator.serviceWorker.register('/sw.js').then(renewAlerts).catch(() => {});
  }, []);
  useEffect(() => onToast(text => setToast({ id: Date.now(), text })), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  let spoken = '';
  if (event) {
    const d = event.delivery;
    const { kind } = outcome(d);
    if (kind === 'wicket') spoken = `Wicket. ${d.dismissed} ${howOut(d)}.`;
    else if (kind === 'four' || kind === 'six') spoken = `${d.striker} hits ${kind}.`;
  }
  return (
    <>
      <div className="sr" aria-live="polite">{spoken}</div>
      <div role="status">{toast && <div className="toast" key={toast.id}>{toast.text}</div>}</div>
    </>
  );
}
