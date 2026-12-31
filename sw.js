// Works with no signal: everything is cached on first open. Run `npm run build` after changing any file.
const V = "proteus-1cda2421e2";
const FILES = ["./", "index.html", "app.css", "manifest.webmanifest", "js/app.js", "js/session.js", "js/signal.js", "js/hal.js", "js/plan.js", "js/debrief.js", "js/mood.js", "js/hear.js", "js/ear.js", "js/store.js", "js/voice.js", "js/script.js", "js/art.js", "js/play.js", "js/intro.js", "js/course.js", "js/body.js", "js/map.js", "js/camera.js", "js/spot.js", "js/buoy-model.js", "js/fix.js", "js/beach.js", "media/intro.mp4", "media/paper.webp", "media/fredoka.woff2", "media/figures.woff2", "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png"];
self.addEventListener("install", e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith("proteus-") && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method === "GET" && new URL(e.request.url).host === "tile.openstreetmap.org") return void e.respondWith(tile(e.request, e));
  if (e.request.method === "GET" && /\/(pose|ear\/vosk-\d)/.test(e.request.url)) return void e.respondWith(caches.open("halpose").then(async c => { const hit = await c.match(e.request.url); if (hit) return hit; const r = await fetch(e.request); if (r.ok) await c.put(e.request.url, r.clone()).catch(() => {}); return r; }));     // the body finder: big, so only fetched when the camera is first used. The recogniser for "Hey Hal" is the same; it stores its own word model
  if (e.request.method === "GET" && /\/ear\/vosk-small/.test(e.request.url)) return void e.respondWith(caches.open("halear").then(c => c.match(e.request.url)).then(hit => hit ?? fetch(e.request)));     // js/ear.js puts it there until the recogniser has unpacked it
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin || /\/(voice|ear)\//.test(e.request.url)) return;     // js/voice.js keeps the recordings itself
  const range = e.request.headers.get("range")?.match(/bytes=(\d+)-(\d*)/);
  if (range) return void e.respondWith(part(e.request, +range[1], range[2]));
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r ?? fetch(e.request)));
});
// Map squares you've looked at stay on the phone for a month, so the course still shows with no signal at the beach.
async function tile(req, e) {
  const c = await caches.open("halmap"), hit = await c.match(req.url), age = hit ? Date.now() - Date.parse(hit.headers.get("date") ?? 0) : 0; if (hit && age < 26e8) return hit;
  try { const r = await fetch(req); if (r.ok) e.waitUntil(c.put(req.url, r.clone()).then(async () => { const k = await c.keys(); if (k.length > 500) await Promise.all(k.slice(0, 60).map(x => c.delete(x))); }).catch(() => {})); return r; } catch { return hit ?? Response.error(); }
}
// Safari asks for films a piece at a time and won't play one that arrives whole.
async function part(req, from, to) {
  const hit = await caches.match(req.url, { ignoreSearch: true }); if (!hit) return fetch(req);
  const b = await hit.blob(), end = Math.min(to ? +to : b.size - 1, b.size - 1); if (from > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${b.size}` } });
  return new Response(b.slice(from, end + 1), { status: 206, headers: { "Content-Type": hit.headers.get("Content-Type") ?? "video/mp4", "Content-Length": String(end + 1 - from), "Content-Range": `bytes ${from}-${end}/${b.size}`, "Accept-Ranges": "bytes" } });
}
