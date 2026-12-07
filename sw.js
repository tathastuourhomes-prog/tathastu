/* Tathastu service worker: offline app shell + phone notifications (Firebase Cloud Messaging) */
const CACHE = 'tathastu-v1.0.4';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'i18n.js', 'config.js', 'manifest.json',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/badge-72.png'];

importScripts('config.js');
const CFG = self.TATHASTU_CONFIG || {};

if (CFG.FIREBASE && CFG.FIREBASE.apiKey) {
  try {
    importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
                  'https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');
    firebase.initializeApp(CFG.FIREBASE);
    const messaging = firebase.messaging();
    messaging.onBackgroundMessage(function (payload) {
      // Messages carry a "notification" block, which the browser shows by itself.
      // Only show one ourselves when a message arrives with data alone.
      if (payload.notification) return;
      const d = payload.data || {};
      self.registration.showNotification(d.title || 'Tathastu', {
        body: d.body || '', icon: 'icons/icon-192.png', badge: 'icons/badge-72.png', data: { link: d.link || '' }
      });
    });
  } catch (e) { /* notifications stay off; the app still works */ }
}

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
  e.respondWith(fetch(e.request).then(function (res) {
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
