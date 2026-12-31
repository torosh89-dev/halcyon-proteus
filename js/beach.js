// "Mark from the beach": pictures from a few spots along the sand, buoys found in each, then placed on the map. Pictures are studied on the phone and not kept.
import { spot, snap, steady, guess } from "./spot.js";
import { aim, locate, sortCourse, readExif, Lens } from "./fix.js";
import { project } from "./course.js";
import { Chart } from "./map.js";

const NEED = 3, APART = 15, MOST = 9, LENS = 0.78, WIDE = 2560, rad = Math.PI / 180, wrap = a => ((a + 540) % 360 + 360) % 360 - 180;       // LENS: a phone's main camera, focal length over picture length; the solver adjusts it
const $ = (q, el) => el.querySelector(q), far = (a, b) => Math.hypot(...project(a)(b));

/** The phone's direction. iPhones give a compass that is only true when held flat, and a turning sense that is good at any angle: each flat moment sets one by the other. */
const compass = {
  now: null, flat: [], rough: null, abs: false,
  on() { this.now = null; this.flat = []; this.rough = null; this.abs = false; window.addEventListener("deviceorientation", this.read); window.addEventListener("deviceorientationabsolute", this.read); },
  off() { window.removeEventListener("deviceorientation", this.read); window.removeEventListener("deviceorientationabsolute", this.read); },
  read: e => {
    const c = compass; if (e.alpha == null) return; const abs = e.type === "deviceorientationabsolute" || (e.absolute && e.webkitCompassHeading === undefined); if (c.abs && !abs) return; if (abs) c.abs = true; c.now = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
    if (e.webkitCompassHeading >= 0 && !(e.webkitCompassAccuracy < 0)) { const s = { t: performance.now(), turn: wrap(e.webkitCompassHeading + e.alpha), sd: Math.min(15, Math.max(6, (e.webkitCompassAccuracy ?? 12) / 2)) }; if (Math.abs(e.beta) < 40 && Math.abs(e.gamma) < 40) c.flat = [...c.flat.filter(x => s.t - x.t < 1500), s]; else c.rough = { ...s, sd: 15 }; }
  },
  get set() { return this.abs || this.flat.length > 8; },
  /** {turn, sd}: what to add to the turning sense to get north, and how far off that may be. */
  get north() { if (this.abs) return { turn: 0, sd: 8 }; if (this.flat.length > 2) { const z = this.flat[0].turn; return { turn: z + this.flat.reduce((a, f) => a + wrap(f.turn - z), 0) / this.flat.length, sd: this.flat.at(-1).sd }; } return this.rough; },
};

/** app: {here, gps, gpsText, toast, openSheet, sheet, draft, keepDraft, save, close}. draft: pictures from an earlier try, so a closed app loses nothing. */
export function beachScreen(host, app) {
  const el = document.createElement("div"); el.className = "boat shore"; host.append(el);
  let mode = "", stream = null, video = null, raf = 0, timer = 0, chart = null, shot = null, queue = [], zoom = 1, shut = false, busy = false, finds = [], result = null, suspect = null, lane = 0, tick = 0, run = 0, level = 0, told = false, lens = new Lens();
  const kept = app.draft && Date.now() - app.draft.at < 3 * 3600e3 ? app.draft : { views: [], lands: [] }, views = kept.views, lands = kept.lands, store = () => app.keepDraft(views.length ? { at: Date.now(), views, lands } : null);
  const spots = () => views.reduce((a, v) => a.some(s => far(s, v) < APART) ? a : [...a, v], []), hint = t => { const e = $("#s-say", el); if (e && e.textContent !== t) e.textContent = t; };
  const grab = most => { const k = Math.min(1, most / Math.max(video.videoWidth, video.videoHeight)), c = document.createElement("canvas"); c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k); const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(video, 0, 0, c.width, c.height); return { c, img: x.getImageData(0, 0, c.width, c.height) }; };
  /** Reads directions off a camera frame, if the phone knows how it's held. */
  const sense = ({ width: W, height: H }) => { const n = compass.now; if (!n || n.beta == null) return null; const f = (lens.value ?? LENS * zoom) * Math.max(W, H), a = aim({ ...n, turn: compass.north?.turn ?? 0 }, screen.orientation?.angle ?? window.orientation ?? 0, f); return { a, f, opts: Math.abs(a.up) < 25 ? { horizon: x => H / 2 + a.horizon(x - W / 2), rowsPerDegree: f * rad } : {} }; };
  /** Phones freeze the camera behind a call or another app, and the compass drifts meanwhile, so both start afresh. */
  const wake = () => { if (shut || document.hidden || mode !== "live" || busy) return; const t = stream?.getVideoTracks()[0]; if (stream && t?.readyState === "live" && !t.muted && !video.paused) return; stopCamera(); compass.flat = []; compass.rough = null; goLive(); }, back = () => { if (!document.hidden) setTimeout(wake, 400); };
  const later = () => new Promise(r => setTimeout(r, 0));

  function stopCamera() { cancelAnimationFrame(raf); clearTimeout(timer); clearInterval(tick); stream?.getTracks().forEach(t => t.stop()); stream = video = null; }
  function close() { if (shut) return; shut = true; document.removeEventListener("visibilitychange", back); stopCamera(); compass.off(); chart?.stop(); el.remove(); app.close(); }
  const frame = (title, body, foot, left = "Close") => { chart?.stop(); chart = null; el.innerHTML = `<header><button class="back" data-s="${left === "Close" ? "close" : "live"}">‹ ${left}</button><h2>${title}</h2><span></span></header><div class="hold">${body}</div><footer>${foot}</footer>`; };

  // ------------------------------------------------------------ looking through the camera
  async function goLive() {
    mode = "live"; shot = null; finds = []; const n = spots().length, mine = ++run;
    frame(`Spot ${n + 1}`, `<canvas id="s-see" aria-label="Camera"></canvas><p class="lab over-lab"><span id="s-gps"></span><span id="s-n"></span></p><div class="chips" id="s-zoom"></div>`,
      `<p id="s-say" aria-live="polite"></p><button class="btn go" data-s="take">Take this spot</button><div class="row"><label class="btn">Use photos<input type="file" id="s-file" accept="image/jpeg" multiple></label><button class="btn" data-s="place" ${n < NEED ? "disabled" : ""}>Place buoys</button></div>${views.length ? `<button class="link" data-s="wipe">Start again</button>` : ""}`);
    $("#s-file", el).onchange = e => { queue = [...e.target.files]; nextPhoto(); };
    clearInterval(tick); tick = setInterval(status, 400); status();
    if (!stream) {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw 0; const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 3840 }, height: { ideal: 2160 } } }); if (shut) return s.getTracks().forEach(t => t.stop());
        stream = s; video = document.createElement("video"); video.muted = video.playsInline = true; video.setAttribute("playsinline", ""); video.srcObject = s; const t = s.getVideoTracks()[0]; t.onended = wake; t.onmute = () => setTimeout(wake, 1500); await video.play().catch(() => {}); zoom = 1; lens = new Lens();
      } catch (e) { stream = null; if (mode === "live" && !told) app.toast(e?.name === "NotAllowedError" ? "Camera access is off. Allow Camera for this site, or use photos." : "The camera isn't available. You can use photos instead."); told = true; return; }
    }
    if (mode !== "live" || mine !== run) return; zooms(); see(); look();
  }
  function zooms() {
    const cap = stream.getVideoTracks()[0].getCapabilities?.().zoom, box = $("#s-zoom", el); if (!cap || !box || cap.max < 1.9 || cap.min > 1) return; box.innerHTML = [1, 2, 3].filter(z => z <= cap.max).map(z => `<button class="chip" data-zoom="${z}" aria-pressed="${z === zoom}">${z}×</button>`).join("");
  }
  function status() {
    if (mode !== "live") return; const g = $("#s-gps", el), v = $("#s-n", el), n = spots().length; if (g) g.textContent = app.gpsText(); if (v) v.textContent = `${n} of ${NEED} spots`; if (busy) return;
    const p = app.here(), close = p && views.length ? Math.min(...views.map(s => far(s, p))) : Infinity, last = views.at(-1);
    hint(!p ? "Waiting for GPS. Stand in the open." : p.acc > 20 ? "GPS is rough here. Wait for it to settle." : close < APART && last ? `Walk along the beach: ${Math.round(close)} m so far. 50 m or more is best.` : !compass.now ? "Waiting for the compass." : !compass.set ? "Hold the phone flat for a second, then point it at the buoys." : finds.length ? `I can see ${finds.length} ${finds.length === 1 ? "buoy" : "buoys"}. Hold still and take it.` : "Point at the buoys, with the sea level across the picture.");
  }
  /** Draws the picture to fit, with a box round each find. view: {k, x, y} is how picture pixels land on the canvas. */
  function paint(source, W, H, list, view) {
    const c = $("#s-see", el); if (!c) return null; const d = Math.min(devicePixelRatio, 2), cw = Math.round(c.clientWidth * d), ch = Math.round(c.clientHeight * d); if (!cw || !ch) return null; if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const fit = Math.min(cw / W, ch / H), k = fit * (view?.zoom ?? 1), x0 = cw / 2 - (view?.x ?? W / 2) * k, y0 = ch / 2 - (view?.y ?? H / 2) * k, x = c.getContext("2d"); x.fillStyle = "#1a100c"; x.fillRect(0, 0, cw, ch); x.drawImage(source, x0, y0, W * k, H * k); x.font = `600 ${15 * d}px Fredoka,sans-serif`; x.textAlign = "center"; x.lineJoin = "round"; const tags = [];
    for (const f of list) {
      const a = x0 + f.x * k, b = y0 + f.y * k, w = Math.max(16 * d, (f.w ?? 0) * k + 10 * d), h = Math.max(24 * d, (f.h ?? 0) * k + 10 * d), m = b - (f.h ?? 0) * k / 2, name = f.id ? "Landmark" : { turn: "Turn?", slalom: "Slalom?" }[f.type] ?? "Buoy"; x.beginPath(); if (f.id) { x.moveTo(a, b - 26 * d); x.lineTo(a, b + 8 * d); } else if (f.type === "turn") x.ellipse(a, m, w / 2 + 4 * d, h / 2 + 4 * d, 0, 0, 7); else x.rect(a - w / 2, m - h / 2, w, h);
      for (const [s, l] of [["#1a100c", 6], ["#fff", 3]]) { x.strokeStyle = s; x.lineWidth = l * d; x.stroke(); } let ty = (f.id ? b - 26 * d : m - h / 2) - 10 * d; const half = x.measureText(name).width / 2 + 3 * d; while (tags.some(t => Math.abs(t[0] - a) < t[2] + half && Math.abs(t[1] - ty) < 17 * d)) ty -= 17 * d; tags.push([a, ty, half]); x.strokeStyle = "#1a100c"; x.lineWidth = 5 * d; x.strokeText(name, a, ty); x.fillStyle = "#fff"; x.fillText(name, a, ty);
    }
    return { k: k / d, x0: x0 / d, y0: y0 / d };
  }
  function see() {                                    // fills the screen, and slides to keep the sea level in view
    if (mode !== "live" || !video) return; const c = $("#s-see", el); if (video.videoWidth && c) { const k = video.videoWidth, H = video.videoHeight, a = c.clientWidth / k, b = c.clientHeight / H, fill = a > b ? a / b : 1, half = c.clientHeight / 2 / (Math.min(a, b) * fill), want = finds.length ? finds.reduce((s, f) => s + f.y, 0) / finds.length * k : H / 2; level += 0.1 * (want - level || 0); if (!level) level = want;
      paint(video, k, H, finds.map(f => ({ ...f, x: f.x * k, y: f.y * k, w: f.w * k, h: f.h * k })), { x: k / 2, y: half * 2 >= H ? H / 2 : Math.min(H - half, Math.max(half, level)), zoom: fill }); }
    raf = requestAnimationFrame(see);
  }
  function look() {                                   // a quick look twice a second, for the boxes on the live picture
    clearTimeout(timer); if (mode !== "live" || !video) return;
    if (!busy && video.videoWidth) { const { img } = grab(1280), s = sense(img), g = spot(img, s?.opts), t = guess(g); if (s) lens.see(g, s.a.heading, img.width, Math.max(img.width, img.height)); finds = g.map((f, i) => ({ x: f.x / img.width, y: f.y / img.width, w: f.w / img.width, h: f.h / img.width, type: t[i] })); }
    timer = setTimeout(look, 500);
  }
  async function take() {
    if (busy) return; const p = app.here(); if (!video?.videoWidth) return app.toast("The camera isn't ready yet."); if (!p) return app.toast("Still looking for GPS. Try again in a moment."); if (p.acc > 30) return app.toast("GPS is too rough here. Wait for it to settle."); if (!compass.now || !compass.north) return app.toast("I can't tell which way the phone points. Allow Motion for this site, or use photos."); if (views.length >= MOST) return app.toast("That's plenty of pictures. Place the buoys.");
    busy = true; hint("Hold still."); const film = [], north = { ...compass.north }; let last, s;
    try { for (let i = 0; i < 4; i++) { last = grab(WIDE); s = sense(last.img); film.push(spot(last.img, s?.opts)); await new Promise(r => setTimeout(r, 120)); if (shut || mode !== "live") return; } } finally { busy = false; }
    const { width: W, height: H } = last.img, l = (x, y) => s.a.look(x - W / 2, y - H / 2);
    review({ ...last, finds: steady(film), at: { lat: p.lat, lon: p.lon, acc: p.acc, heading: s.a.heading, sd: north.sd, from: "compass" }, read: (x, y, h) => ({ az: l(x, y).az, ...(h && { h: l(x, y - h).up - l(x, y).up }) }) });
  }

  // ------------------------------------------------------------ photos from the phone's own camera
  async function nextPhoto() {
    const file = queue.shift(); if (!file) return goLive(); if (views.length >= MOST) { queue = []; app.toast("That's plenty of pictures. Place the buoys."); return goLive(); }
    try {
      const e = readExif(await file.arrayBuffer()); if (e.lat === undefined || e.heading === undefined) { app.toast(`${file.name} doesn't say ${e.lat === undefined ? "where it was taken" : "which way it faced"}. Turn on Location for the Camera, and choose Options, Location when you pick photos.`); return nextPhoto(); }
      const b = await createImageBitmap(file), k = Math.min(1, WIDE / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(b, 0, 0, c.width, c.height); b.close(); const img = x.getImageData(0, 0, c.width, c.height), f = (e.f35 ?? 27) / 43.27 * Math.hypot(c.width, c.height);
      if (shut) return; review({ c, img, finds: spot(img), at: { lat: e.lat, lon: e.lon, acc: e.acc ?? 8, heading: e.heading, sd: 9, from: "photo" }, read: (px, y, h) => ({ az: Math.atan((px - c.width / 2) / f) / rad, ...(h && { h: Math.atan(h / f) / rad }) }) });
    } catch { app.toast(`${file.name} couldn't be read. Choose a JPEG photo.`); nextPhoto(); }
  }

  // ------------------------------------------------------------ checking a picture
  function review(s) {
    mode = "check"; cancelAnimationFrame(raf); clearTimeout(timer); clearInterval(tick); const W = s.img.width, H = s.img.height, tag = () => { const t = guess(s.finds.map(f => ({ h: f.h ?? NaN, fat: f.fat }))); s.finds.forEach((f, i) => { f.type = t[i]; }); }; shot = s; s.marks = []; tag();
    const ys = s.finds.map(f => f.y), xs = s.finds.map(f => f.x), v = s.view = s.finds.length ? { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, zoom: Math.min(6, Math.max(1, 0.7 * W / (Math.max(...xs) - Math.min(...xs) + W / 12))) } : { x: W / 2, y: H / 2, zoom: 1 };
    frame("Check it", `<canvas id="s-see" aria-label="The picture. Tap a buoy to add it or take it away"></canvas><div class="zoom"><button data-s="in" aria-label="Zoom in">+</button><button data-s="out" aria-label="Zoom out">−</button></div>`,
      `<p id="s-say" aria-live="polite"></p><div class="row"><button class="btn" data-s="land">Landmark</button><button class="btn" data-s="live">Again</button></div><button class="btn go" data-s="use">Use this picture</button>`, "Camera");
    let land = false, place = null; const draw = () => { place = paint(s.c, W, H, [...s.finds, ...s.marks], v); $("[data-s=use]", el).disabled = !s.finds.length; $("[data-s=land]", el).setAttribute("aria-pressed", land); hint(land ? "Tap a fixed landmark, like a pier end or a tower." : s.finds.length ? `${s.finds.length} ${s.finds.length === 1 ? "buoy" : "buoys"}. Tap one I missed, or tap a box to remove it.` : "I can't see a buoy. Tap each one at the waterline."); };
    s.draw = draw; s.toggle = () => { land = !land; draw(); }; const c = $("#s-see", el), on = new Map(); let moved = 0; c.style.touchAction = "none";
    c.onpointerdown = e => { c.setPointerCapture(e.pointerId); if (!on.size) moved = 0; on.set(e.pointerId, [e.clientX, e.clientY]); if (on.size > 1) moved = 99; };
    c.onpointermove = e => { const w = on.get(e.pointerId); if (!w || !place) return; const n = [e.clientX, e.clientY], o = [...on].find(([k]) => k !== e.pointerId)?.[1]; moved += Math.hypot(n[0] - w[0], n[1] - w[1]); on.set(e.pointerId, n); if (moved < 8) return; if (o) v.zoom = Math.min(12, Math.max(1, v.zoom * Math.hypot(n[0] - o[0], n[1] - o[1]) / Math.max(1, Math.hypot(w[0] - o[0], w[1] - o[1])))); else { v.x -= (n[0] - w[0]) / place.k; v.y -= (n[1] - w[1]) / place.k; } draw(); };
    c.onpointercancel = e => on.delete(e.pointerId);
    c.onpointerup = e => {
      if (!on.delete(e.pointerId) || moved >= 8 || !place) return; const r = c.getBoundingClientRect(), x = (e.clientX - r.left - place.x0) / place.k, y = (e.clientY - r.top - place.y0) / place.k, reach = 22 / place.k; if (x < 0 || y < 0 || x > W || y > H) return;
      const hit = [...s.finds, ...s.marks].find(f => Math.abs(f.x - x) < reach + (f.w ?? 0) / 2 && y < f.y + reach && y > f.y - (f.h ?? 0) - reach); if (hit) { s.finds = s.finds.filter(f => f !== hit); s.marks = s.marks.filter(f => f !== hit); tag(); return draw(); }
      if (land) { land = false; draw(); return pickLand(x, y, s); } s.finds.push(snap(s.img, x, y, reach) ?? { x, y }); tag(); draw();
    };
    new ResizeObserver(() => { if (shot === s && c.isConnected) draw(); }).observe(c); draw();
  }
  function pickLand(x, y, s) {
    const add = id => { s.marks = [...s.marks.filter(m => m.id !== id), { x, y, id }]; s.draw(); }, fresh = () => pin(p => { const id = Math.max(0, ...lands.map(l => l.id)) + 1; lands.push({ id, ...p }); add(id); }); if (!lands.length) return fresh();
    app.openSheet("Which landmark?", `<div class="group">${lands.map(l => `<button class="item" data-l="${l.id}"><b>Landmark ${l.id}, ${Math.round(far(s.at, l))} m away</b></button>`).join("")}<button class="item" data-l="0"><b>A new one</b></button></div>`, "Cancel"); app.sheet.onclick = e => { const l = e.target.closest("[data-l]")?.dataset.l; if (l === undefined) return; app.sheet.close(); +l ? add(+l) : fresh(); };
  }
  /** Asks where a landmark is on the map. */
  function pin(done) {
    const box = document.createElement("div"); box.className = "boat shore"; box.innerHTML = `<header><button class="back" data-p>‹ Back</button><h2>Landmark</h2><span></span></header><div class="hold"><div class="fill"></div></div><footer><p>Tap exactly where it stands on the map. It needs signal to load.</p></footer>`; host.append(box);
    const m = new Chart($(".fill", box), { onTap: p => { m.stop(); box.remove(); done(p); } }); m.look(shot.at, 16); m.set(lands.map(l => ({ ...l, label: l.id })), shot.at); $("[data-p]", box).onclick = e => { e.stopPropagation(); m.stop(); box.remove(); };
  }
  function use() {
    const s = shot; if (!s?.finds.length) return; views.push({ ...s.at, sights: s.finds.map(f => ({ ...s.read(f.x, f.y, f.h), ...(f.rgb && { rgb: f.rgb }), ...(f.h >= 12 && { fat: f.fat }) })), marks: s.marks.map(m => ({ id: m.id, az: s.read(m.x, m.y).az })) }); store(); compass.flat = []; navigator.vibrate?.(60);
    if (queue.length) return nextPhoto(); const n = spots().length; goLive(); if (n >= NEED) app.toast("That's enough spots. Place the buoys, or add more to sharpen them.");
  }

  // ------------------------------------------------------------ the answer
  async function place() {
    stopCamera(); mode = "place"; run++; frame("Working it out", "", "<p>Lining up your pictures.</p>", "Camera"); await later(); await later(); if (shut || mode !== "place") return;
    views.forEach((v, i) => { v.n = i + 1; }); const r = locate(views, lands); if (!r.ok) { app.toast(r.why); return goLive(); } const kinds = sortCourse(r.buoys, r.spots); suspect = r.suspect ?? null; result = r.buoys.map((b, i) => ({ ...b, ...kinds[i] })).sort((a, b) => a.out - b.out); lane = 0; const lanes = 1 + Math.max(...result.map(b => b.lane));
    frame("Your buoys", `<div class="fill"></div>`, `${lanes > 1 ? `<div class="seg">${Array.from({ length: lanes }, (_, i) => `<button data-lane="${i}">Lane ${i + 1}</button>`).join("")}</div>` : ""}<div class="group found" id="s-list"></div><p class="small" id="s-say">${r.why ?? `${lanes > 1 ? "Lanes run left to right, looking out to sea. " : ""}Tap a buoy to change its kind.`}</p>${suspect && views.length > NEED ? `<button class="btn" data-s="skip">Try without picture ${suspect.n}</button>` : ""}<button class="btn go" data-s="save">Use these buoys</button>`, "Add a spot");
    chart = new Chart($(".fill", el), { onTap: (_, i) => { const b = chart.marks[i]?.of; if (b) flip(b); } }); chart.fit([...result, ...views]); show();
  }
  const mine = () => result.filter(b => b.lane === lane && !b.stray), odd = () => result.filter(b => b.stray);
  function flip(b) { if (b.stray) { b.stray = false; b.lane = lane; b.sure = true; return show(); } b.type = b.type === "turn" ? "slalom" : "turn"; b.sure = true; show(); }
  function show() {
    const m = mine(), rest = result.filter(b => b.lane !== lane || b.stray); chart.set([...m.map((b, i) => ({ lat: b.lat, lon: b.lon, acc: b.acc, est: true, type: b.type, label: i + 1, of: b })), ...rest.map(b => ({ lat: b.lat, lon: b.lon, type: b.type, done: true, label: b.stray ? "?" : "", loose: true, of: b.stray ? b : null }))], null); el.querySelectorAll("[data-lane]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.lane === lane));
    $("#s-list", el).innerHTML = m.map((b, i) => `<button class="item" data-b="${i}"><span><b>${i + 1}. ${b.type === "turn" ? "Turning buoy" : "Slalom buoy"}</b><small>${Math.round(b.out)} m out, within about ${Math.max(3, Math.round(b.acc))} m${b.sure ? "" : ". Check its kind"}</small></span><span class="mute">Change</span></button>`).join("") + odd().map((b, i) => `<button class="item" data-odd="${i}"><span><b>Left out</b><small>${Math.round(b.out)} m out. Doesn't fit a lane, so it may be a boat</small></span><span class="mute">Add</span></button>`).join("");
  }
  el.onclick = e => {
    e.stopPropagation(); const b = e.target.closest("button"); if (!b) return; const d = b.dataset, k = d.s;
    if (d.zoom) { zoom = +d.zoom; lens = new Lens(); stream?.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom }] }).then(zooms, () => { zoom = 1; zooms(); }); } if (d.lane) { lane = +d.lane; show(); } if (d.b) flip(mine()[d.b]); if (d.odd) flip(odd()[d.odd]);
    if (k === "close") close(); if (k === "live") { queue = []; goLive(); } if (k === "take") take(); if (k === "use") use(); if (k === "land") shot.toggle(); if (k === "in" || k === "out") { shot.view.zoom = Math.min(12, Math.max(1, shot.view.zoom * (k === "in" ? 1.6 : 1 / 1.6))); shot.draw(); }
    if (k === "skip") { views.splice(views.indexOf(suspect), 1); store(); place(); }
    if (k === "place") place(); if (k === "wipe") { views.length = lands.length = 0; store(); goLive(); }
    if (k === "save") { const found = mine().map(({ lat, lon, acc, type }) => ({ lat, lon, acc, type })); views.length = lands.length = 0; store(); app.save(found); close(); }
  };
  document.addEventListener("visibilitychange", back); compass.on(); goLive();
}
