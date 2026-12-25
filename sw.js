/* GOTRAK - membuat aplikasi bisa dibuka tanpa sinyal, dan mengirim antrean saat sinyal kembali.
   Kalau index.html diperbarui, naikkan angka VERSI. */
const VERSI = 'gotrak-12';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSI).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('gotrak-') && x !== VERSI).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
self.addEventListener('sync', e => { if (e.tag === 'kirim') e.waitUntil(kirim()); });

const p = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function kirim() {
  await navigator.locks.request('gotrak-sync', async () => {
    const db = await p(indexedDB.open('gotrak', 1));
    const set = await p(db.transaction('kv').objectStore('kv').get('set')) || {};
    if (!set.url || !set.key || set.putus || set.peran === 'daftar' || (set.akun && set.akun.status !== 'Aktif')) return;
    const all = await p(db.transaction('rec').objectStore('rec').getAll());
    for (const r of all.filter(x => x.status === 'pending')) {
      const { out, photos, status, err, ...rec } = r;
      const res = await fetch(set.url, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'save', key: set.key, id: r.id, type: r.type, flat: out.flat, color: out.color,
          rec: { ...rec, photos: photos.map(f => ({ id: f.id, url: f.url || '' })) },
          photos: photos.filter(f => f.data && !f.url).map(f => ({ id: f.id, data: f.data }))
        })
      }).then(x => x.json());
      if (res.code === 'MILIK') continue;
      if (!res.ok) return; // kunci salah dll.: ditampilkan saat aplikasi dibuka
      const st = db.transaction('rec', 'readwrite').objectStore('rec');
      const now = await p(st.get(r.id));
      if (!now) continue;
      now.photos.forEach(f => { if (res.photos[f.id]) f.url = res.photos[f.id]; });
      if (now.updatedAt === r.updatedAt) { now.status = 'synced'; now.err = ''; }
      await p(st.put(now));
    }
    new BroadcastChannel('gotrak').postMessage('synced');
  });
}
