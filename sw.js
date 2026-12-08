/* Tathastu service worker: offline app shell + phone notifications (own web push, no Firebase) */
const CACHE = 'tathastu-v1.0.7';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'i18n.js', 'config.js', 'manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/badge-72.png'];

importScripts('config.js');
const CFG = self.TATHASTU_CONFIG || {};

// Phone notifications: Tathastu's own web push (no Firebase). A push carries no content;
// the phone asks Tathastu what is new (using the saved login) and shows the latest item.
function showNote(n, unread, more) {
  try { if (self.navigator && self.navigator.setAppBadge) { unread ? self.navigator.setAppBadge(unread) : self.navigator.clearAppBadge(); } } catch (x) {}
  self.clients.matchAll({ type: 'window' }).then(function (cs) { cs.forEach(function (c) { c.postMessage('refresh'); }); });
  return self.registration.showNotification(n.title || 'Tathastu', {
    body: (n.body || '') + (more > 0 ? ' (+' + more + ' more)' : ''), icon: 'icons/icon-192.png', badge: 'icons/badge-72.png',
    tag: n.id || 'tathastu', renotify: true, data: { link: n.link || '' } });
}
self.addEventListener('push', function (e) {
  let d = null; try { d = e.data ? e.data.json() : null; } catch (x) { d = null; }
  const fallback = { title: 'Tathastu', body: 'You have a new update.' };
  if (d && d.title) { e.waitUntil(showNote(d)); return; }
  e.waitUntil(caches.open('tathastu-login').then(function (c) { return c.match('token'); }).then(function (r) { return r ? r.text() : ''; })
    .then(function (tok) {
      if (!tok || !CFG.API_URL) return showNote(fallback);
      return fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'notif_peek', token: tok, payload: {} }) })
        .then(function (r) { return r.json(); })
        .then(function (j) { const it = (j && j.items) || []; return it.length ? showNote(it[0], j.unread, (j.unread || 0) - 1) : showNote(fallback); });
    }).catch(function () { return showNote(fallback); }));
});

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== 'tathastu-login' && k !== IMG; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Network first for the app's own files (so updates arrive), cache as fallback when offline.
const IMG = 'tathastu-img';
// Site photos: keep a copy on the phone so they show instantly next time.
function cachedPhoto(req) {
  return caches.open(IMG).then(function (c) {
    return c.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok || res.type === 'opaque') {
          c.put(req, res.clone());
          c.keys().then(function (k) { if (k.length > 250) k.slice(0, k.length - 250).forEach(function (r) { c.delete(r); }); });
        }
        return res;
      });
    });
  });
}
self.addEventListener('fetch', function (e) {
  const url = new URL(e.request.url);
  if (e.request.method === 'GET' && url.hostname === 'drive.google.com' && url.pathname === '/thumbnail') { e.respondWith(cachedPhoto(e.request)); return; }
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Always ask the server whether a file changed (cheap), so updates reach phones at once.
  const req = e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(fetch(req).then(function (res) {
    const copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
    return res;
  }).catch(function () {
    return caches.match(e.request).then(function (r) { return r || caches.match('index.html'); });
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  const link = (e.notification.data && (e.notification.data.link || (e.notification.data.FCM_MSG && e.notification.data.FCM_MSG.data && e.notification.data.FCM_MSG.data.link))) || '';
  const target = self.registration.scope + (link ? '#' + link : '');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (const c of list) { if ('focus' in c) { c.navigate(target); return c.focus(); } }
    return self.clients.openWindow(target);
  }));
});
