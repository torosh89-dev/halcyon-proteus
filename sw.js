// Works with no signal: everything is cached on first open. Run `npm run build` after changing any file.
const V = "proteus-542b5fc95d";
const FILES = ["./", "index.html", "app.css", "manifest.webmanifest", "js/app.js", "js/session.js", "js/signal.js", "js/hal.js", "js/store.js", "js/voice.js", "js/script.js", "js/art.js", "js/intro.js", "media/intro.mp4", "media/paper.webp", "media/fredoka.woff2", "media/figures.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("proteus-") && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin || /\/voice\//.test(e.request.url)) return;     // js/voice.js keeps the recordings itself
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r ?? fetch(e.request)));
});
