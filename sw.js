// Works with no signal: everything is cached on first open. Run `npm run build` after changing any file.
const V = "proteus-49e28093b0";
const FILES = ["./", "index.html", "app.css", "manifest.webmanifest", "js/app.js", "js/session.js", "js/signal.js", "js/hal.js", "js/store.js", "js/voice.js", "js/script.js", "js/art.js", "js/intro.js", "media/intro.mp4", "media/paper.webp", "media/fredoka.woff2", "media/figures.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("proteus-") && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin || /\/voice\//.test(e.request.url)) return;     // js/voice.js keeps the recordings itself
  const range = e.request.headers.get("range")?.match(/bytes=(\d+)-(\d*)/);
  if (range) return void e.respondWith(part(e.request, +range[1], range[2]));
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r ?? fetch(e.request)));
});
// Safari asks for films a piece at a time and won't play one that arrives whole.
async function part(req, from, to) {
  const hit = await caches.match(req.url, { ignoreSearch: true }); if (!hit) return fetch(req);
  const b = await hit.blob(), end = Math.min(to ? +to : b.size - 1, b.size - 1); if (from > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${b.size}` } });
  return new Response(b.slice(from, end + 1), { status: 206, headers: { "Content-Type": hit.headers.get("Content-Type") ?? "video/mp4", "Content-Length": String(end + 1 - from), "Content-Range": `bytes ${from}-${end}/${b.size}`, "Accept-Ranges": "bytes" } });
}
