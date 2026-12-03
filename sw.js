/* GCA Fleet — service worker (PWA + Web Push stockage) */
var CACHE = 'gca-fleet-v2.45';

self.addEventListener('install', function(event) {
  self.skipWaiting();
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('push', function(event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {}
  var title = data.title || 'GCA Fleet — Stockage';
  var body = data.body || '';
  var tag = data.tag || 'gca-storage-alert';
  var targetUrl = data.url || './';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: './icon-192.png',
      tag: tag,
      renotify: true,
      data: { url: targetUrl }
    })
  );
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  var target = './';
  if (event.notification.data && event.notification.data.url) target = event.notification.data.url;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clientList) {
      for (var i = 0; i < clientList.length; i++) {
        var client = clientList[i];
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});