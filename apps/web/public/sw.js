/* global self, caches, fetch, URL, clients */
const CACHE_NAME = 'nexstock-app-shell-v11';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/nexstock-offline-client.js',
  '/legal-center-data.js',
  '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never intercept or cache live API mutations/queries in Service Worker
  if (url.pathname.startsWith('/v1/') || url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('/index.html'))),
  );
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'NexStock Notification',
    body: 'You have a new NexStock update.',
    notificationId: '',
    notificationKind: 'SUBSCRIPTION',
    eventType: 'SYSTEM_UPDATE',
    severity: 'INFO',
    url: '#dashboard',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    }
  } catch {
    try {
      const rawText = event.data ? event.data.text() : '';
      if (rawText) payload.body = rawText;
    } catch {
      // Fallback to defaults
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || 'NexStock Notification', {
      body: payload.body || '',
      tag: payload.notificationId ? `nexstock-${payload.notificationId}` : undefined,
      data: {
        url: payload.url || '#dashboard',
        notificationId: payload.notificationId || '',
        notificationKind: payload.notificationKind || 'SUBSCRIPTION',
        eventType: payload.eventType || '',
        severity: payload.severity || 'INFO',
      },
      renotify: true,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetHash = (event.notification?.data && event.notification.data.url) || '#dashboard';
  const targetUrl = new URL('/' + (String(targetHash).startsWith('#') ? targetHash : '#' + targetHash), self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'NEXSTOCK_PUSH_CLICK',
            url: targetHash,
            notificationId: event.notification?.data?.notificationId || null,
          });
          return;
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
