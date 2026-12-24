// เก็บเฉพาะโครงเว็บไว้เปิดตอนไม่มีเน็ต ไม่เก็บวิดีโอและไม่ยุ่งกับหน้าทีมงาน
const C = 'shell-1';
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(['/offline', '/logo.svg'])).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/admin')) return;
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).then(r => { const k = r.clone(); if (r.ok && u.pathname === '/') e.waitUntil(caches.open(C).then(c => c.put('/offline', k))); return r }).catch(() => caches.match('/offline')));
  if (u.pathname.startsWith('/build/') || u.pathname === '/logo.svg') e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(C).then(c => c.put(e.request, k))) } return r })));
});
