const C = 'reloj-v4';
const FILES = ['./', 'index.html', 'app.js', 'edit.js', 'manifest.json', 'icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES))));
// Primero la red (para recibir cambios); sin conexión, la copia guardada
self.addEventListener('fetch', e => e.respondWith(
  fetch(e.request, {cache:'no-cache'}).then(r => {
    const copy = r.clone();
    if (r.ok) caches.open(C).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request))
));
