const CACHE_NAME = 'baatcheet-shell-v10';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll([
          '/icon.svg',
          '/calc-icon.svg',
          '/calc-icon-192.png',
          '/calc-icon-512.png',
          '/calc-icon-maskable-512.png',
          '/manifest.webmanifest',
          '/bell-sound.mp3',
        ])
      )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== 'GET' ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/ws' ||
    url.pathname === '/version.json' ||
    url.pathname === '/offline.html'
  ) {
    return;
  }

  // Network-first for HTML & app bundles so installed PWA / Mobile APK always gets live updates
  event.respondWith(
    fetch(event.request, { cache: event.request.mode === 'navigate' ? 'no-store' : 'default' })
      .then((res) => {
        if (res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'BaatCheet', body: event.data ? event.data.text() : 'New notification' };
  }

  const isCall = data.type === 'call';
  const isNudge = data.type === 'nudge';
  // Privacy-first: never expose sender name, caller, or message text on lockscreen notifications
  const title = 'BaatCheet';
  const body = 'Tap to open';
  const tag = isCall
    ? `baatcheet-call-${data.callId || 'live'}`
    : isNudge
    ? `baatcheet-nudge-${data.senderId || 'ping'}`
    : `baatcheet-msg-${data.conversationId || 'chat'}`;

  const options = {
    body,
    icon: '/icon.svg',
    badge: '/icon.svg',
    sound: '/bell-sound.mp3',
    tag,
    renotify: true,
    requireInteraction: true,
    vibrate: isCall ? [500, 200, 500, 200, 500, 200, 500] : [250, 100, 250, 100, 400],
    data,
    actions: isCall
      ? [
          { action: 'answer', title: 'Answer' },
          { action: 'decline', title: 'Decline' },
        ]
      : [{ action: 'open', title: 'Open' }],
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          client.postMessage({ type: 'PUSH_RECEIVED', data });
        }
      }),
    ])
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action || 'open';
  const params = new URLSearchParams();
  if (data.conversationId) params.set('openConv', String(data.conversationId));
  if (data.callId) params.set('incomingCall', String(data.callId));
  if (action) params.set('callAction', String(action));
  const targetUrl = params.toString() ? `/?${params.toString()}` : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'NOTIFICATION_ACTION', action, data });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
