/* Offline support and wicket alerts. */
const PAGES = 'kb-pages-v2', FILES = 'kb-files-v2';
const SHELL = ['/', '/match', '/scorecard', '/predictions', '/results'];

self.addEventListener('install', e => {
  // Take each page and the scripts it names, so the scorecard opens with no signal at all.
  e.waitUntil((async () => {
    const pages = await caches.open(PAGES), files = await caches.open(FILES);
    const wanted = new Set(['/icon.svg', '/manifest.webmanifest']);
    for (const url of SHELL) {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) continue;
      const html = await res.clone().text();
      await pages.put(url, res);
      for (const m of html.matchAll(/\/_next\/static\/[^"'\\ )]+/g)) wanted.add(m[0]);
    }
    await Promise.all([...wanted].map(u => files.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== PAGES && k !== FILES) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;

  if (url.pathname.startsWith('/_next/static/')) { // named by content, so a cached copy is always right
    e.respondWith(caches.match(request).then(hit => hit ?? fetch(request).then(res => { if (res.ok) { const c = res.clone(); caches.open(FILES).then(f => f.put(request, c)); } return res; })));
    return;
  }
  const isState = /^\/api\/matches\/[^/]+\/(state|games)$/.test(url.pathname);
  if (request.mode === 'navigate' || isState) { // newest first, last known if there is no network
    e.respondWith(fetch(request).then(res => { if (res.ok) { const c = res.clone(); caches.open(PAGES).then(p => p.put(url.pathname, c)); } return res; })
      .catch(async () => (await caches.match(url.pathname)) ?? (isState ? Response.error() : (await caches.match('/')) ?? Response.error())));
  }
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { /* show the default text */ }
  e.waitUntil(self.registration.showNotification(d.title ?? 'Wicket', { body: d.body ?? 'A wicket has just fallen.', icon: '/icon-192.png', badge: '/icon-192.png', tag: 'wicket', renotify: true, data: { url: d.url ?? '/match' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => list[0] ? list[0].focus() : self.clients.openWindow(e.notification.data?.url ?? '/match')));
});
