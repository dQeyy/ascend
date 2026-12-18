const fs = require('fs');
const read = f => fs.readFileSync(f, 'utf8');
const css = read('src/style.css'), engine = read('src/engine.js'), art = read('src/art.js'), app = read('src/app.js'), exdata = read('src/exdata.js');
const VERSION = 'v3-' + Date.now();
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#04060c">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="ASCEND">
<meta name="format-detection" content="telephone=no">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="icon" href="icon-192.png">
<title>ASCEND</title>
<style>
${css}
</style>
</head>
<body>
<div id="app"></div>
<noscript>ASCEND needs JavaScript turned on.</noscript>
<script>
${exdata}
</script>
<script>
${engine}
</script>
<script>
${art}
</script>
<script>
${app}
</script>
</body>
</html>
`;
fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/index.html', html);
fs.writeFileSync('docs/manifest.webmanifest', JSON.stringify({
  name: 'ASCEND · Body Leveling System', short_name: 'ASCEND', start_url: './', scope: './', display: 'standalone', orientation: 'portrait',
  background_color: '#04060c', theme_color: '#04060c',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
}, null, 2));
fs.writeFileSync('docs/sw.js', `// Offline cache for ASCEND. Bump VERSION on each build.
const VERSION = '${VERSION}';
const FILES = ['./', './index.html', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // network first for the page so updates arrive, cache as fallback offline
  e.respondWith(fetch(e.request).then(r => { if (r.ok && new URL(e.request.url).origin === location.origin) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
});
`);
console.log('built docs/', html.length, 'bytes');
