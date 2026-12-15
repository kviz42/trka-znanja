/* Trka znanja service worker: after the first visit the game also works without internet.
   The page is fetched from the network first, so a new version arrives as soon as there is a connection,
   and the saved copy is used offline. Icons, fonts and the Firebase library (www.gstatic.com) are served from the saved copy first.
   VERSION is stamped by tools/bundle.py, so every build replaces the old saved copy. */
const VERSION = 'f6cecd29a2';
const CACHE = 'trka-znanja-' + VERSION;
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];
const FONT_HOSTS = ['www.gstatic.com'];   /* the Firebase library; the fonts are the game's own files (fonts/) */

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('trka-znanja-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const save = (req, res) => caches.open(CACHE).then(c => c.put(req, res));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const page = req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/questions.json');
  if (page && url.origin === location.origin) {
    /* no-cache: always ask GitHub (ETag) instead of a copy the phone's browser kept up to 10 minutes */
    e.respondWith(fetch(req, {cache: 'no-cache'})
      .then(res => { if (res.ok) save(req, res.clone()); return res; })
      .catch(() => caches.match(req, {ignoreSearch: true}).then(hit => hit || caches.match('index.html'))));
    return;
  }
  if (url.origin === location.origin || FONT_HOSTS.includes(url.host)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') save(req, res.clone());
      return res;
    })));
  }
});

/* push notifications (index.html „push notifications”, tools/obavijesti/worker.js): the worker sends FCM data
   {t: inv|req|gift, title, body, url, go, tag, icon}. Every push shows a notification (iPhone and Chrome take the
   permission back otherwise). icon = the sender's head (Android, big picture), badge = white runner in the status bar.
   Buttons (Android; iPhone shows none): invite „Uđi u sobu” / „Kasnije”, request „Prihvati” / „Kasnije”, gift „Otvori poklon”. */
const ACTS = {inv: [{action: 'go', title: 'Uđi u sobu'}, {action: 'later', title: 'Kasnije'}],
  req: [{action: 'go', title: 'Prihvati'}, {action: 'later', title: 'Kasnije'}], gift: [{action: 'go', title: 'Otvori poklon'}]};
const BUZZ = {inv: [250, 120, 250, 120, 400], req: [180, 100, 180], gift: [120, 80, 120, 80, 300]};
self.addEventListener('push', e => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = j.data || j; } catch (err) {}
  const title = d.title || 'Trka znanja', t = d.t || '';
  e.waitUntil(self.registration.showNotification(title, {body: d.body || '', tag: d.tag || 'tz', renotify: true,
    icon: /^data:image\//.test(d.icon || '') ? d.icon : 'icons/icon-192.png', badge: 'icons/badge-96.png',
    actions: ACTS[t] || [], vibrate: BUZZ[t] || [200], data: {url: d.url || './', go: d.go || d.url || './'}, lang: 'hr'}));
});

/* tap on the notification: open (or bring up) the game; „go” buttons also do the thing: the game reads
   #obavijest=inv-CODE (accept the invite) or #obavijest=req-UID (accept the request); an open game gets it as a message */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  if (e.action === 'later') return;
  const dt = e.notification.data || {}, go = e.action === 'go';
  const url = new URL((go ? dt.go : dt.url) || './', self.registration.scope).href, hash = new URL(url).hash;
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(list => {
    const c = list.find(w => w.url.startsWith(self.registration.scope));
    if (!c) return self.clients.openWindow(url);
    if (go && hash) c.postMessage({tzgo: hash});
    return c.focus().catch(() => self.clients.openWindow(url));
  }));
});
