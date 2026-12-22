self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data.json(); } catch { payload = { title: 'MessMate', body: event.data?.text() || 'You have an update.' }; }
  event.waitUntil(self.registration.showNotification(payload.title || 'MessMate', {
    body: payload.body || 'You have an update.',
    icon: '/icon.svg',
    badge: '/icon.svg',
    data: { url: '/' }
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    const existing = windows.find(client => 'focus' in client);
    return existing ? existing.focus() : clients.openWindow('/');
  }));
});
