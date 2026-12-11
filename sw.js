/* Trka znanja service worker: after the first visit the game also works without internet.
   The page is fetched from the network first, so a new version arrives as soon as there is a connection,
   and the saved copy is used offline. Icons, fonts and the Firebase library (www.gstatic.com) are served from the saved copy first.
   VERSION is stamped by tools/bundle.py, so every build replaces the old saved copy. */
const VERSION = '1649f84db7';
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
