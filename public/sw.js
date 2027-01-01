// Fourux: só notificações no celular. Não guarda páginas em cache (cada publicação nova chega sem atraso).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { body: event.data ? event.data.text() : '' };
  }
  // O iPhone exige mostrar uma notificação para cada envio
  event.waitUntil(self.registration.showNotification(data.title || 'Fourux', {
    body: data.body || '',
    icon: '/icons/icon-192.png?v=2',
    badge: '/icons/badge-72.png?v=2',
    tag: data.tag || undefined,
    // quiet: o aviso muda de texto sem tocar nem vibrar outra vez
    renotify: Boolean(data.tag) && !data.quiet,
    silent: Boolean(data.quiet),
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((w) => w.url.startsWith(self.location.origin));
    if (open) {
      if ('navigate' in open) await open.navigate(url).catch(() => {});
      return open.focus();
    }
    return self.clients.openWindow(url);
  })());
});
