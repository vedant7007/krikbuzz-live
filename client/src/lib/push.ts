import { api } from './api';
/** Wicket alerts through the browser's own push service. They arrive even when the site is closed. */
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}
/** Alerts run for a few hours after each visit, so the server never pushes for ever to a phone that lost interest. */
export async function renewAlerts() {
  const sub = await currentSubscription();
  if (sub) await api.pushSubscribe(sub.toJSON());
}
export async function turnOnAlerts() {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in your browser settings, then try again.');
  const { key } = await api.pushKey();
  const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
  await api.pushSubscribe(sub.toJSON());
  return sub;
}
export async function turnOffAlerts() {
  const sub = await currentSubscription();
  if (!sub) return;
  await api.pushUnsubscribe(sub.endpoint).catch(() => {});
  await sub.unsubscribe();
}
