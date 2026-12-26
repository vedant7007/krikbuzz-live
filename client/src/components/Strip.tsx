'use client';
import { store, useLive } from '@/lib/store';

/** Says plainly when the page is not live, and what the fan is looking at instead. */
export function Strip() {
  const link = useLive(l => l.link);
  const savedAt = useLive(l => l.savedAt);
  const failed = useLive(l => l.failed);
  const time = savedAt && new Date(savedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  let text = '';
  if (failed) text = failed;
  else if (savedAt) text = `You are seeing the score saved on this device at ${time}. It will catch up as soon as you are back online.`;
  else if (link === 'offline') text = 'You are offline. Every ball you miss will be replayed when you are back.';
  else if (link === 'reconnecting') text = 'The line dropped. Reconnecting, and you will not miss a ball.';
  if (!text) return null;
  return <div className="strip" role="status"><div className="wrap"><span>{text}</span><button className="textbtn" onClick={store.retryNow}>Try now</button></div></div>;
}
