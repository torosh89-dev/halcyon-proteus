// Screens and phone sensors. The rowing logic lives in session.js, signal.js and hal.js.
import { Simulator, splitOf } from "./signal.js";
import * as H from "./hal.js";
import { Session, amountText } from "./session.js";
import * as S from "./store.js";
import * as V from "./voice.js";
import { art, figure, morph } from "./art.js";
import { playIntro, skipIntro } from "./intro.js";

const { settings: cfg, keep } = S, { fmtSplit, fmtTime } = H;
const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const km = m => m >= 10000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m).toLocaleString("en-GB")} m`;
const nf = (v, d = 0) => Number.isFinite(v) && v !== null ? v.toFixed(d) : "–";
const sp = v => v == null || !Number.isFinite(v) ? "–" : fmtSplit(v);
const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
const I = { play: svg('<path d="M8 5l11 7-11 7z" fill="currentColor"/>'), pause: svg('<path d="M8 5v14M16 5v14"/>'), flag: svg('<path d="M6 21V4h11l-2 4 2 4H6"/>'), next: svg('<path d="M4 7h10a5 5 0 0 1 0 10H6M9 13l-4 4 4 4"/>'), mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'), lock: svg('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'), sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600 19 19M19 5l-1.400 1.400M6.400 17.600 5 19"/>'), voice: svg('<path d="M4 10v4h4l5 4V6L8 10zM17 9a4 4 0 0 1 0 6"/>') };
let toastT; const toast = t => { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove("on"), 4200); };

// ---------------------------------------------------------------- sheet

const sheet = $("#sheet");
function openSheet(title, body, done = "Close") { sheet.innerHTML = `<div class="sh"><h2>${esc(title)}</h2><button data-close>${done}</button></div>${body}`; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
sheet.addEventListener("click", e => { if (e.target === sheet || e.target.closest("[data-close]")) sheet.close(); });
sheet.addEventListener("close", () => { stopListening(); sheet.onclick = null; });

// ---------------------------------------------------------------- phone sensors

const gps = { fix: null, err: null, watch: null };
const clock = () => (performance.timeOrigin + performance.now()) / 1000;
function watchGPS() {
  if (gps.watch !== null || !navigator.geolocation) { if (!navigator.geolocation) gps.err = "No GPS here"; return; }
  gps.watch = navigator.geolocation.watchPosition(p => {
    if (!cfg.gps) keep({ gps: true });
    gps.err = null; gps.fix = { t: clock(), lat: p.coords.latitude, lon: p.coords.longitude, speed: p.coords.speed, acc: p.coords.accuracy };
    if (live && !live.sim) live.s.fix(gps.fix);
    showGPS();
  }, e => { gps.err = e.code === 1 ? "Location is off" : "Looking for GPS"; if (e.code === 1) { navigator.geolocation.clearWatch(gps.watch); gps.watch = null; keep({ gps: false }); } showGPS(); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
const fresh = () => gps.fix && clock() - gps.fix.t < 6;
const gpsText = () => gps.err ?? (fresh() ? `GPS ±${Math.round(gps.fix.acc)} m` : gps.watch !== null ? "Looking for GPS" : "GPS starts with your row");
const showGPS = () => { const e = $("#gps"); if (e) e.textContent = gpsText(); };

let motionSeen = false;
function onMotion(e) {
  const a = e.acceleration?.x != null ? e.acceleration : e.accelerationIncludingGravity;
  if (a?.x == null) return; motionSeen = true;
  if (live && !live.sim) live.s.imu((performance.timeOrigin + e.timeStamp) / 1000, a.x, a.y, a.z);
}
async function askMotion() {
  const D = window.DeviceMotionEvent; if (!D) return false;
  try { if (D.requestPermission && await D.requestPermission() !== "granted") return false; } catch { return false; }
  window.removeEventListener("devicemotion", onMotion); window.addEventListener("devicemotion", onMotion); return true;
}
let wake; const keepAwake = async () => { try { wake = await navigator.wakeLock?.request("screen"); } catch { /* low battery mode */ } };

// ---------------------------------------------------------------- voice

const voiceText = () => ({ ready: "Recorded voice, saved for offline", loading: `Saving Hal's voice: ${V.voice.pct}%` })[V.voice.state] ?? "Using this phone's voice";
V.voice.onchange = () => { const e = $("#vstate"); if (e) e.textContent = voiceText(); };
const speak = (text, urgent) => { if (cfg.voice) V.speak(text, urgent); };
const Rec = window.SpeechRecognition ?? window.webkitSpeechRecognition; let rec = null;
function stopListening() { try { rec?.abort(); } catch { /* already stopped */ } if (rec) V.audioMode("playback"); rec = null; }
function listen(onText, onState) {
  stopListening(); if (!Rec) return onState("off");
  try {
    V.audioMode("auto"); rec = new Rec(); rec.lang = "en-GB"; rec.interimResults = true;
    rec.onresult = e => { const r = e.results[e.results.length - 1]; onState("hearing", r[0].transcript); if (r.isFinal) onText(r[0].transcript); };
    rec.onerror = e => { if (e.error !== "aborted") onState("off"); }; rec.onend = () => onState("ended"); rec.start(); onState("on");
  } catch { onState("off"); }
}

// ---------------------------------------------------------------- home

const PRESETS = [
  { name: "Just row" }, { kind: "distance", amount: 500, reps: 1, rest: 0 }, { kind: "distance", amount: 2000, reps: 1, rest: 0 },
  { kind: "distance", amount: 500, reps: 8, rest: 120 }, { kind: "time", amount: 240, reps: 4, rest: 180 }, { kind: "time", amount: 1200, reps: 3, rest: 180, rate: 18 }, { kind: "strokes", amount: 20, reps: 10, rest: 60 },
];
const wName = w => !w?.kind ? "Just row" : `${w.reps > 1 ? `${w.reps} × ` : ""}${amountText(w.kind, w.amount)}`;
const wHow = w => !w?.kind ? "Split, rate and distance. Hal coaches." : [w.reps > 1 && w.rest ? `${amountText("time", w.rest)} rest` : "", w.rate ? `rate ${w.rate}` : "", w.split ? `split ${fmtSplit(w.split).slice(0, -2)}` : "", w.standing ? "standing start" : "rolling start"].filter(Boolean).join(", ");
const same = (a, b) => wName(a) === wName(b) && (a?.rest || 0) === (b?.rest || 0) && (a?.rate || 0) === (b?.rate || 0);

let tab = "row", sessions = []; const FIG = { row: "bird", log: "snake", hal: "proteus", set: "seal" };
const view = $("#view");
const dayKey = d => { d = new Date(d); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

const TABS = {
  row() {
    const w = cfg.workout, real = sessions.filter(s => s.source !== "sim"), days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
    const m = days.map(d => real.filter(s => dayKey(s.date) === dayKey(d)).reduce((a, s) => a + s.dist, 0)), top = Math.max(...m, 1), sum = m.reduce((a, b) => a + b, 0);
    const ios = /iPhone|iPad/.test(navigator.userAgent), app = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    view.innerHTML = `<header class="brand"><h1 aria-label="Proteus by Halcyon">${art("word")}${art("by")}</h1><button data-a="sim">Simulated row</button></header>
      ${figure("bird", 1)}
      <button class="face" data-a="build" aria-label="Change workout. ${esc(wName(w))}"><span class="what">${wName(w)}</span><span class="how">${wHow(w)}</span><span class="edit">Change workout</span></button>
      <button class="drop" id="start" data-a="start"><span>Start</span></button>
      <p class="ready"><span id="gps">${gpsText()}</span><span>${cfg.voice ? "Hal is on" : "Hal is muted"}</span></p>
      <h2>Workouts</h2><div class="chips">${PRESETS.map((p, i) => `<button class="chip" data-p="${i}" aria-pressed="${same(p, w)}">${wName(p)}</button>`).join("")}</div>
      <h2>Last seven days</h2><p class="mute" style="margin:-4px auto 12px">${sum ? `${km(sum)} rowed. The bigger the drop, the further you went.` : "Each day you row leaves a drop of ink here."}</p>
      <div class="week">${days.map((d, i) => `<div class="${m[i] ? "on" : ""} ${i === 6 ? "today" : ""}" aria-label="${d.toLocaleDateString("en-GB", { weekday: "long" })}: ${km(m[i])}"><span><i style="width:${m[i] ? Math.max(20, Math.sqrt(m[i] / top) * 100).toFixed(0) : 14}%"></i></span>${d.toLocaleDateString("en-GB", { weekday: "short" })}</div>`).join("")}</div>
      ${ios && !app ? `<h2>Put it on your Home Screen</h2><p class="mute">In Safari, tap Share, then Add to Home Screen. It then opens full screen and works with no signal.</p>` : ""}`;
  },
  log() {
    const real = sessions.filter(s => s.source !== "sim"), d = real.reduce((a, s) => a + s.dist, 0), t = real.reduce((a, s) => a + s.time, 0);
    view.innerHTML = `<header class="top"><h1>Log</h1>${figure("snake")}</header>${sessions.length ? `<div class="tot"><div><b>${km(d)}</b><span>total</span></div><div><b>${Math.floor(t / 3600)}h ${Math.floor(t / 60) % 60}m</b><span>on the water</span></div><div><b>${real.length}</b><span>${real.length === 1 ? "outing" : "outings"}</span></div></div>
      <div style="margin-top:20px">${sessions.map(s => `<button class="sess" data-s="${esc(s.id)}"><span><b>${km(s.dist)}</b>${s.source === "sim" ? '<span class="tag">Simulated</span>' : s.source === "unit" ? '<span class="tag">Unit</span>' : ""}</span><span><b class="num">${sp(s.avgSplit)}</b></span><span class="mute">${new Date(s.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${fmtTime(s.time)}</span><span class="mute">rate ${nf(s.avgRate)}</span></button>`).join("")}</div>`
      : `<p class="mute" style="margin-top:12px">No outings yet. Finish a row and it lands here with its route, splits and Hal's debrief.</p>`}
      <h2>From your Proteus unit</h2><p class="mute">Open a session's strokes.csv to see it here, with the camera's technique analysis.</p>
      <label class="btn" style="margin-top:14px;cursor:pointer">Import strokes.csv<input type="file" id="imp" accept=".csv,text/csv" style="position:absolute;opacity:0;width:1px"></label>`;
    $("#imp").onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const s = S.fromProteusCSV(await f.text(), f.lastModified); await S.saveSession(s); sessions = await S.allSessions(); render(); showSession(s.id); } catch (x) { toast(x.message); }
    };
  },
  hal() {
    view.innerHTML = `<header class="top"><div><h1>Hal</h1><p class="mute">Your coach and cox. Ask about technique here; on the water, press Talk.</p></div>${figure("proteus")}</header>
      <form class="ask"><input id="q" placeholder="Why does the boat check?" enterkeyhint="send" autocomplete="off" aria-label="Question for Hal"><button>Ask</button></form><div id="ans" aria-live="polite"></div>
      <h2>Technique</h2><div class="group">${Object.values(H.TOPICS).map(t => `<button class="item" data-t="${t.key}"><b>${t.title[0].toUpperCase() + t.title.slice(1)}</b><span class="mute" aria-hidden="true">›</span></button>`).join("")}</div>`;
    $(".ask").onsubmit = e => { e.preventDefault(); const q = $("#q").value.trim(); if (q) reply(H.answer(q)); $("#q").blur(); };
  },
  set() {
    const sw = (k, t, d) => `<button class="item" role="switch" aria-checked="${!!cfg[k]}" data-sw="${k}"><span><b>${t}</b><small>${d}</small></span><span class="sw"></span></button>`;
    const seg = (k, t, o) => `<div class="item"><b>${t}</b><div class="seg">${o.map(([v, l]) => `<button data-set="${k}" data-v="${v}" aria-pressed="${String(cfg[k]) === String(v)}">${l}</button>`).join("")}</div></div>`;
    view.innerHTML = `<header class="top"><h1>Settings</h1>${figure("seal")}</header><h2>Screen</h2><div class="group">${seg("theme", "Display", [["day", "Daylight"], ["night", "Night"]])}${seg("window", "Split average", [[3, "3 s"], [6, "6 s"], [10, "10 s"]])}</div>
      <h2>Hal</h2><div class="group">${sw("voice", "Spoken coaching", `<span id="vstate">${voiceText()}</span>`)}${seg("chat", "Cues", [["quiet", "Few"], ["normal", "Some"], ["chatty", "Many"]])}${sw("autoExplain", "Explain at rest", "When a cue isn't working, Hal goes deeper once you paddle")}${seg("callEvery", "Call split and rate<small>Every so many strokes</small>", [[0, "Off"], [30, "30"], [60, "60"]])}</div>
      <h2>Opening</h2><div class="group">${sw("intro", "Logo intro", "Plays each time you open the app")}<button class="item" data-a="intro"><span><b>Play it now</b><small>With sound</small></span><span class="mute" aria-hidden="true">›</span></button></div>
      <h2>Mounting your phone</h2><p class="mute">Fix it firmly to the boat, at any angle, in a waterproof case. Stroke rate comes from the boat's movement, so a loose phone or a pocket gives poor readings. Hal finds the bow direction in your first few strokes.</p>
      <h2>Good to know</h2><p class="mute">Keep the app open while you row: iPhones stop GPS for web apps when the screen locks, so Proteus keeps the screen on. Technique cues about your body need the unit's camera. On the phone alone, Hal coaches rate, split, rhythm and slide control.</p><p class="mute" style="margin-top:10px">Your sessions stay on this phone. Export the ones you want to keep from the Log.</p>`;
  },
};
const reply = a => { $("#ans").innerHTML = `<div class="ans">${(a ?? ["I don't know that one. Try the catch, the slide, rate, breathing or boat check."]).map(x => `<p>${esc(x)}</p>`).join("")}</div>`; };
function render() { TABS[tab](); $$("#tabs button").forEach(b => b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")); }
$("#tabs").onclick = e => { const t = e.target.closest("button")?.dataset.tab; if (t) { const was = FIG[tab]; tab = t; render(); view.scrollTop = 0; morph($(".fig", view), was); } };
view.onclick = e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.a === "start") start(false); if (d.a === "sim") start(true); if (d.a === "build") builder(); if (d.a === "intro") { V.hush(); openAgain(true); }
  if (d.p) { const p = PRESETS[d.p]; keep({ workout: p.kind ? { ...p } : null }); const x = $(".chips").scrollLeft, y = view.scrollTop; render(); $(".chips").scrollLeft = x; view.scrollTop = y; }
  if (d.s) showSession(d.s);
  if (d.t) { const t = H.TOPICS[d.t]; reply([...t.why, `The fix: ${t.fix}`, t.drill]); view.scrollTo({ top: 0, behavior: "smooth" }); }
  if (d.sw) { keep({ [d.sw]: !cfg[d.sw] }); b.setAttribute("aria-checked", cfg[d.sw]); }
  if (d.set) { keep({ [d.set]: isNaN(d.v) ? d.v : +d.v }); $$(`[data-set=${d.set}]`).forEach(x => x.setAttribute("aria-pressed", x === b)); }
};

// ---------------------------------------------------------------- workout builder

const range = (a, b, s) => Array.from({ length: Math.floor((b - a) / s) + 1 }, (_, i) => a + i * s);
const OPT = {
  distance: [100, 200, 250, 300, 400, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 21097],
  time: [20, 30, 40, 45, 60, 90, 120, 180, 240, 300, 360, 420, 480, 600, 720, 900, 1200, 1500, 1800, 2400, 2700, 3600], strokes: [5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100],
  reps: range(1, 20, 1), rest: [0, 15, 30, 45, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600], rate: [0, ...range(16, 46, 1)], split: [0, ...range(85, 180, 1)],
};
function builder() {
  const w = { kind: "", amount: 500, reps: 1, rest: 0, rate: 0, split: 0, standing: false, ...cfg.workout };
  const step = (k, t, v) => `<div class="step"><b>${t}</b><button data-st="${k}" data-d="-1" aria-label="${t}: less">−</button><output>${v}</output><button data-st="${k}" data-d="1" aria-label="${t}: more">+</button></div>`;
  const draw = () => {
    const y = sheet.scrollTop;
    openSheet("Workout", `<div class="seg">${[["", "Just row"], ["distance", "Distance"], ["time", "Time"], ["strokes", "Strokes"]].map(([k, t]) => `<button data-k="${k}" aria-pressed="${w.kind === k}">${t}</button>`).join("")}</div>
      ${w.kind ? step("amount", "Piece", amountText(w.kind, w.amount)) + step("reps", "Repeats", w.reps) + (w.reps > 1 ? step("rest", "Rest", w.rest ? amountText("time", w.rest) : "None") : "") + step("rate", "Target rate", w.rate || "Off") + step("split", "Target split", w.split ? fmtSplit(w.split).slice(0, -2) : "Off")
      + `<div class="seg" style="margin-top:8px"><button data-go="0" aria-pressed="${!w.standing}">Rolling start</button><button data-go="1" aria-pressed="${w.standing}">Standing start</button></div><p class="mute small" style="margin-top:10px">${w.standing ? "The clock starts on your first stroke." : "Hal counts you in over three strokes, then the clock starts."}</p>` : `<p class="mute" style="margin:18px 0 6px">No set piece. You can still ask Hal for one on the water: “five hundred metre piece”.</p>`}
      <button class="btn go" data-use>Use this workout</button>`, "Cancel"); sheet.scrollTop = y;
  };
  const nudge = (k, d) => { const o = OPT[k === "amount" ? w.kind : k]; let i = o.indexOf(w[k]); if (i < 0) i = o.findIndex(x => x >= w[k]); if (k === "split" && !w.split && d > 0) i = o.indexOf(120) - 1; if (k === "rate" && !w.rate && d > 0) i = o.indexOf(24) - 1; w[k] = o[Math.min(Math.max(i + d, 0), o.length - 1)]; };
  draw();
  sheet.onclick = e => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.k !== undefined) { w.kind = d.k; if (d.k && !OPT[d.k].includes(w.amount)) w.amount = { distance: 500, time: 240, strokes: 20 }[d.k]; draw(); }
    if (d.st) { nudge(d.st, +d.d); draw(); $(`[data-st=${d.st}][data-d="${d.d}"]`, sheet)?.focus(); }
    if (d.go) { w.standing = d.go === "1"; draw(); }
    if ("use" in d) { keep({ workout: w.kind ? { ...w } : null }); sheet.close(); render(); }
  };
}

// ---------------------------------------------------------------- live session

const PREVIEW = window !== window.top;               // shown inside another page, where GPS and downloads are blocked
let live = null; const box = $("#live");
const FIELDS = {
  dist: ["Distance", s => Math.round(s.distance).toLocaleString("en-GB"), "m"], time: ["Time", s => fmtTime(s.elapsed), ""],
  dps: ["Per stroke", s => nf(s.last?.dps, 1), "m"], ratio: ["Slide : drive", s => nf(s.last?.ratio, 1), ""], strokes: ["Strokes", s => s.strokes.length, ""],
  avg: ["Avg split", s => s.distance > 20 ? sp(s.elapsed / s.distance * 500) : "–", ""], speed: ["Speed", s => nf(s.speed, 1), "m/s"], check: ["Catch check", s => nf(s.last?.check, 1), "m/s²"],
  clock: ["Clock", () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }), ""],
};

async function start(sim) {
  if (live) return;
  if (!sim && PREVIEW) return toast("This preview can't use GPS. Tap Simulated row to see it working.");
  if (cfg.voice) V.unlock();
  let motion = true;
  if (!sim) { motion = await askMotion(); watchGPS(); }
  keepAwake();
  const src = sim ? new Simulator({ seed: Date.now() % 9999 }) : null, t0 = sim ? 0 : clock();
  const s = new Session(t0, { window: cfg.window, chat: cfg.chat, callEvery: cfg.callEvery, autoExplain: cfg.autoExplain, sim }, line => { if (line.kind !== "you" && (!live?.sim || live.x === 1)) speak(line.text, line.kind === "call" || line.kind === "answer"); });
  live = { s, sim: src, x: 1, page: 0, last: performance.now(), saved: performance.now(), motion };
  if (!sim && fresh()) s.fix({ ...gps.fix, t: gps.fix.t });
  drawLive(); box.hidden = false;
  if (cfg.workout?.kind) { s.startWorkout(cfg.workout); goPage(1); }
  live.timer = setInterval(loop, 100); loop();
  if (!sim && !motion) toast("Motion access is off, so there's no stroke rate. Allow Motion for this site, then start again.");
  else if (!sim) setTimeout(() => { if (live && !live.sim && !motionSeen) toast("This device has no motion sensor, so there's no stroke rate."); }, 4000);
}

/** How the simulated rower rows: warms up, rushes for a while, works in pieces, rests between them. */
function plan(t) {
  const p = live.s.pieces, wob = 0.05 * Math.sin(t / 23) + 0.03 * Math.sin(t / 7);
  if (live.s.paused || p.phase === "rest") return { rate: 0 };
  if (p.active) { const f = (live.s.elapsed - p.t0) / 100, r = live.s.rate || 28; return { rate: r, ratio: 1.75 - 0.1 * Math.min(f, 1), speed: 2.75 + r * 0.056 - 0.12 * Math.min(f, 1.5) + wob }; }
  const rush = t % 240 > 45 && t % 240 < 110, r = live.s.rate || 20;
  return { rate: r, ratio: rush ? 1.35 : 2.4, speed: 2.75 + r * 0.054 - (rush ? 0.12 : 0) + wob };
}

function loop() {
  const now = performance.now(), dt = Math.min((now - live.last) / 1000, 0.5), s = live.s; live.last = now;
  if (live.sim) { for (let left = dt * live.x; left > 1e-6; left -= 0.1) { live.sim.run(Math.min(left, 0.1), plan, (...a) => s.imu(...a), f => s.fix(f)); s.tick(live.sim.t); } }
  else { s.tick(clock()); if (now - live.saved > 15000 && s.strokes.length > 5) { live.saved = now; S.saveLive(s.record()).catch(() => {}); } }
  if (s.pieces.phase !== live.phase) { if (live.phase !== undefined && s.pieces.phase === "pending") goPage(1); live.phase = s.pieces.phase; }
  paint();
}

function drawLive() {
  const f = i => `<button data-f="${i}"><span class="lab"><span></span></span><span class="val"></span></button>`;
  box.className = cfg.theme; box.innerHTML = `<div class="bar"><span id="l-gps"></span>${live.sim ? `<div class="sim" role="group" aria-label="Simulation speed">${[1, 4, 10].map(x => `<button data-x="${x}" aria-pressed="${x === 1}">${x}×</button>`).join("")}</div>` : ""}
      <button data-a="voice" aria-label="Hal's voice" class="${cfg.voice ? "" : "off"}">${I.voice}</button><button data-a="theme" aria-label="Daylight or night display">${I.sun}</button><button data-a="lock" aria-label="Lock the screen against splashes">${I.lock}</button></div>
    <div id="lcd"><div class="pages" tabindex="-1">
      <div class="page p1"><div class="c-split"><span class="lab"><span>Split /500 m</span><span id="l-dev"></span></span><span class="val" id="l-split"></span><div class="dev" id="l-bar" hidden><i></i></div></div>
        <div class="c-rate"><span class="lab"><span>Rate</span><span id="l-rt"></span></span><span class="val" id="l-rate"></span></div><div class="c-curve"><span class="lab">Boat run</span><svg id="l-mini" preserveAspectRatio="none" aria-hidden="true"></svg></div><div class="fields">${[0, 1, 2, 3].map(f).join("")}</div></div>
      <div class="page p2" id="l-piece"></div>
      <div class="page p3"><span class="lab"><span>Boat acceleration, last stroke</span></span><svg id="l-curve" preserveAspectRatio="none" role="img" aria-label="Acceleration through the last stroke against your recent average"></svg><div class="three"><div><span class="lab">Catch check</span><span class="val" id="l-chk"></span></div><div><span class="lab">Drive</span><span class="val" id="l-drv"></span></div><div><span class="lab">Slide</span><span class="val" id="l-rec"></span></div></div></div>
      <div class="page p4" id="l-hal"></div></div><div class="cue idle" id="l-cue"></div></div>
    <div class="keys" id="l-keys"></div>`;
  $(".pages", box).onscroll = e => { live.page = Math.round(e.target.scrollLeft / e.target.clientWidth); };
  live.talkN = -1; live.keys = null; fields();
}
const fields = () => $$("[data-f]", box).forEach((b, i) => { $(".lab span", b).textContent = FIELDS[cfg.fields[i]][0]; b.setAttribute("aria-label", `${FIELDS[cfg.fields[i]][0]}. Tap to change`); });
function goPage(n) { const p = $(".pages", box); live.page = n; p.scrollTo({ left: n * p.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
const put = (id, t) => { const e = $(id, box); if (e && e.textContent !== t) e.textContent = t; };
const curvePath = (c, lo, hi, w = 100, h = 60) => c.map((v, i) => `${i ? "L" : "M"}${(i / (c.length - 1) * w).toFixed(1)} ${(h - (v - lo) / (hi - lo) * h).toFixed(1)}`).join("");

function paint() {
  const s = live.s, now = performance.now(); if (live.painted && now - live.painted < 180) return; live.painted = now;
  put("#l-gps", live.sim ? "Simulated" : gpsText());
  const split = splitOf(s.speed), rate = s.liveRate;
  put("#l-split", fmtSplit(split)); put("#l-rate", Number.isFinite(rate) ? String(Math.round(rate)) : "--");
  const off = s.split && Number.isFinite(split) ? split - s.split : null, bar = $("#l-bar", box); bar.hidden = !s.split;
  put("#l-dev", s.split ? `${off === null ? "" : `${off > 0 ? "+" : "−"}${Math.abs(off).toFixed(1)}  `}target ${fmtSplit(s.split).slice(0, -2)}` : ""); put("#l-rt", s.rate ? `target ${s.rate}` : "");
  if (off !== null) { const w = Math.min(Math.abs(off), 8) / 8 * 50, i = bar.firstElementChild; i.style.cssText = `width:${w}%;left:${off > 0 ? 50 - w : 50}%`; bar.classList.toggle("bad", off > 2); } else bar.firstElementChild.style.width = 0;
  $$("[data-f]", box).forEach((b, i) => { const [, fn, u] = FIELDS[cfg.fields[i]], v = $(".val", b), t = String(fn(s)); if (v.dataset.t !== t) { v.dataset.t = t; v.innerHTML = `${esc(t)}${u ? ` <span style="font-size:.5em;letter-spacing:0;font-weight:700">${u}</span>` : ""}`; } });
  if (live.curveN !== s.strokes.length && s.curves.length) {
    live.curveN = s.strokes.length; const c = s.curves.at(-1), avg = c.map((_, i) => H.mean(s.curves.map(x => x[i]))), lo = Math.min(...c, ...avg) - .3, hi = Math.max(...c, ...avg) + .3, z = 60 + lo / (hi - lo) * 60, p = curvePath(c, lo, hi);
    const zero = `<path d="M0 ${z}H100" stroke="var(--lmute)" stroke-width="1.500" vector-effect="non-scaling-stroke"/>`, line = `<path d="${p}" fill="none" stroke="var(--link)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    const m = $("#l-mini", box), g = $("#l-curve", box); for (const e of [m, g]) e.setAttribute("viewBox", "0 -2 100 64");
    m.innerHTML = zero + line; g.innerHTML = `<path d="${p}L100 ${z}L0 ${z}Z" fill="var(--link)" opacity=".13"/>${zero}<path d="${curvePath(avg, lo, hi)}" fill="none" stroke="var(--lmute)" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 8" vector-effect="non-scaling-stroke"/>${line}`;
  }
  put("#l-chk", nf(s.last?.check, 1)); put("#l-drv", s.last ? `${nf(s.last.drive, 2)}s` : "–"); put("#l-rec", s.last ? `${nf(s.last.rec, 2)}s` : "–");
  paintPiece(s);
  if (live.talkN !== s.talk.length) { live.talkN = s.talk.length; const t = s.talk.slice(-9).reverse(); $("#l-hal", box).innerHTML = `<span class="lab">Hal</span>${t.length ? t.map(x => `<p class="${x.kind === "you" ? "you" : ""}">${x.kind === "you" ? "You: " : ""}${esc(x.text)}</p>`).join("") : "<p>I'll coach once you've found your rhythm.</p>"}`; }
  const line = s.talk.at(-1), on = !s.paused && line && line.kind !== "you" && s.now < Math.max(s.speakingUntil, line.t + 4), cue = $("#l-cue", box), html = s.paused ? "Paused" : on && live.page !== 3 ? esc(line.text) : `<span>${s.det?.calibrated || !s.elapsed ? ["Numbers", "Piece", "Stroke", "Hal"][live.page] : !live.sim && (!live.motion || (!motionSeen && s.elapsed > 4)) ? "Motion is off: no stroke rate" : !Number.isFinite(rate) ? "Finding your stroke…" : "Numbers"}</span><span class="dots">${[0, 1, 2, 3].map(i => `<i class="${i === live.page ? "on" : ""}"></i>`).join("")}</span>`;
  if (live.cue !== html) { live.cue = html; cue.innerHTML = html; cue.classList.toggle("idle", !s.paused && !(on && live.page !== 3)); }
  const keys = s.paused ? "p" : "r";
  if (live.keys !== keys) { live.keys = keys; $("#l-keys", box).innerHTML = s.paused ? `<button class="key" data-a="toggle"><i>${I.play}</i>Resume</button><button class="key" data-a="finish"><i>${I.flag}</i>Finish</button>` : `<button class="key" data-a="toggle"><i>${I.pause}</i>Start/Stop</button><button class="key" data-a="mode" aria-label="Mode. Hold for a lap"><i>${I.next}</i>Mode/Lap</button><button class="key talk" data-a="talk"><i>${I.mic}</i>Talk</button>`; }
}

function paintPiece(s) {
  const p = s.pieces, el = $("#l-piece", box), rate = Number.isFinite(s.liveRate) ? Math.round(s.liveRate) : "--"; let h;
  const head = (a, b = "") => `<span class="lab"><span>${a}</span><span>${b}</span></span>`, of = p.w?.reps > 1 ? `${p.i + 1} of ${p.w.reps}` : "";
  if (p.phase === "active") {
    const r = Math.max(0, p.remaining(s.state)), k = p.w.kind, v = k === "time" ? fmtTime(Math.ceil(r)) : Math.ceil(r), d = s.distance - p.d0, t = s.elapsed - p.t0;
    h = `${head(amountText(k, p.w.amount), of)}<div><span class="val">${v}</span><span class="lab">${{ distance: "metres", time: "time", strokes: "strokes" }[k]} to go</span></div><div class="prog"><i style="width:${(100 * (1 - r / p.w.amount)).toFixed(1)}%"></i></div>
      <div class="two"><div>${head("Split")}<span class="val mid">${fmtSplit(splitOf(s.speed))}</span></div><div>${head("Rate")}<span class="val mid">${rate}</span></div><div>${head("Piece avg")}<span class="val mid">${d > 15 ? fmtSplit(t / d * 500) : "-:--.-"}</span></div><div>${head(k === "time" ? "Metres" : "Time")}<span class="val mid">${k === "time" ? Math.round(d) : fmtTime(t)}</span></div></div>`;
  } else if (p.phase === "rest") {
    const l = p.results.at(-1); h = `${head("Rest", `next ${p.i + 2} of ${p.w.reps}`)}<span class="val">${fmtTime(Math.ceil(Math.max(0, p.remaining(s.state))))}</span><div class="two"><div>${head(`Piece ${l.rep}`)}<span class="val mid">${sp(l.split)}</span></div><div>${head("Rate")}<span class="val mid">${nf(l.rate)}</span></div></div>`;
  } else if (p.phase === "pending") h = `${head(wName(p.w), of)}<span class="val">${p.w.standing ? "Ready" : p.count}</span><p style="font-weight:650;font-size:19px">${p.w.standing ? "Starts on your first stroke." : p.count === 3 ? "Starts after three strokes." : "Building…"}</p>`;
  else if (p.results.length) h = `${head("Pieces")}<table style="font-size:19px"><tbody>${p.results.slice(-7).map(r => `<tr><td style="border-color:var(--lmute)">${r.rep}. ${amountText(r.kind, r.amount)}</td><td style="border-color:var(--lmute)">${sp(r.split)}</td><td style="border-color:var(--lmute)">@ ${nf(r.rate)}</td></tr>`).join("")}</tbody></table>`;
  else h = `${head("Piece")}<p style="font-size:23px;font-weight:700;line-height:1.25">No piece running. Press Talk and say “five hundred metre piece”.</p>`;
  if (live.pieceH !== h) { live.pieceH = h; el.innerHTML = h; }
}

let holdT;
box.addEventListener("pointerdown", e => { live.held = false; if (e.target.closest("[data-a=mode]")) holdT = setTimeout(() => { live.held = true; live.s.lap(); }, 650); });
for (const t of ["pointerup", "pointercancel"]) box.addEventListener(t, () => clearTimeout(holdT));
box.addEventListener("contextmenu", e => e.preventDefault());
box.addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b || !live) return; const d = b.dataset, s = live.s;
  if (d.a === "toggle") { s.paused ? s.resume() : s.pause(); live.painted = 0; paint(); }
  if (d.a === "mode" && !live.held) goPage((live.page + 1) % 4);
  if (d.a === "finish") finish(); if (d.a === "talk") talk(); if (d.a === "lock") lock();
  if (d.a === "voice") { keep({ voice: !cfg.voice }); cfg.voice ? V.unlock() : V.hush(); b.classList.toggle("off", !cfg.voice); toast(cfg.voice ? "Hal's voice is on" : "Hal is muted. Cues still show on screen"); }
  if (d.a === "theme") { keep({ theme: cfg.theme === "day" ? "night" : "day" }); box.className = cfg.theme; }
  if (d.x) { live.x = +d.x; if (live.x > 1) V.hush(); $$("[data-x]", box).forEach(x => x.setAttribute("aria-pressed", x === b)); }
  if (d.f) { const k = Object.keys(FIELDS), f = [...cfg.fields]; let i = k.indexOf(f[d.f]); do i = (i + 1) % k.length; while (f.includes(k[i])); f[d.f] = k[i]; keep({ fields: f }); fields(); live.painted = 0; paint(); }
});
function lock() {
  const l = document.createElement("div"); l.className = "lock"; l.innerHTML = '<div role="button" tabindex="0"><span>Locked. Hold to unlock</span></div>'; box.append(l); let t; const b = l.firstChild;
  const go = e => { e.preventDefault(); l.classList.add("hold"); t = setTimeout(() => l.remove(), 1000); }, stop = () => { clearTimeout(t); l.classList.remove("hold"); };
  b.onpointerdown = go; b.onpointerup = b.onpointerleave = b.onpointercancel = stop; b.onkeydown = e => { if (!e.repeat && (e.key === "Enter" || e.key === " ")) go(e); }; b.onkeyup = stop; b.focus();
}

function talk() {
  const quick = ["What's my split?", "How's my technique?", "Why?", "Give me a drill", "Motivate me", "Five hundred metre piece", "Stop the piece", "Talk less", "Talk more"];
  openSheet("Ask Hal", `<p id="hear" style="font-size:20px;font-weight:600;min-height:29px;margin-bottom:14px" aria-live="polite"></p><div class="wrap">${quick.map(q => `<button class="chip" data-say="${q}">${q}</button>`).join("")}</div><form class="ask" style="margin-bottom:0"><input id="say" placeholder="Or type: rate 24" enterkeyhint="send" autocomplete="off" aria-label="Say to Hal"><button>Ask</button></form>`);
  const say = t => { t = t.trim(); if (!t || !live) return; sheet.close(); const r = live.s.hear(t); if (r.mute !== undefined) { keep({ voice: !r.mute }); r.mute ? V.hush() : V.unlock(); $("[data-a=voice]", box).classList.toggle("off", r.mute); } live.painted = 0; };
  sheet.onclick = e => { const q = e.target.closest("[data-say]")?.dataset.say; if (q) say(q); };
  $(".ask", sheet).onsubmit = e => { e.preventDefault(); say($("#say").value); };
  document.activeElement?.blur?.();
  listen(say, (st, t) => { const h = $("#hear"); if (h) h.textContent = st === "hearing" ? `“${t}”` : st === "on" ? "Listening…" : "Tap a question, or type one."; });
}

async function finish() {
  const s = live.s; clearInterval(live.timer); V.hush(); try { wake?.release(); } catch { /* gone */ }
  const r = s.record(); live = null; box.hidden = true; box.innerHTML = ""; S.clearLive().catch(() => {});
  if (r.strokes.length < 3 && r.dist < 50) { toast("Too short to save."); return render(); }
  try { await S.saveSession(r); } catch { toast("This phone's storage is full, so the session couldn't be saved. Export it now."); }
  sessions = await S.allSessions().catch(() => [r]); if (!sessions.some(x => x.id === r.id)) sessions.unshift(r);
  render(); showSession(r.id);
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && live) keepAwake(); else if (live && !live.sim && live.s.strokes.length > 5) S.saveLive(live.s.record()).catch(() => {}); });
document.addEventListener("keydown", e => {
  if (!live || sheet.open || e.target.closest("button,input")) return;
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") goPage((live.page + (e.key === "ArrowRight" ? 1 : 3)) % 4);
});

// ---------------------------------------------------------------- session detail

const detail = $("#detail"); let shown = null, ro;
function showSession(id) {
  const s = sessions.find(x => x.id === id); if (!s) return; shown = s;
  const st = (v, l) => `<div><b class="num">${v}</b><span>${l}</span></div>`, tech = s.strokes.filter(x => x.tech), med = k => H.median(tech.map(x => x.tech[k]).filter(Number.isFinite));
  const best = s.splits.length > 1 ? Math.min(...s.splits.filter(x => x.len >= 499).map(x => x.split)) : null, d = s.debrief;
  detail.innerHTML = `<button class="back" data-a="back">‹ Log</button><header class="top"><div><h1>${km(s.dist)}</h1><p class="mute">${new Date(s.date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}${s.source === "sim" ? ". Simulated, so it doesn't count in your totals." : s.source === "unit" ? ". From your Proteus unit." : `, ${new Date(s.date).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`}</p></div>${figure("lion")}</header>
    <div class="stats">${st(sp(s.avgSplit), "average split")}${st(nf(s.avgRate, 1), "average rate")}${st(fmtTime(s.time), "time")}${st(sp(s.best), "best 500 m")}${st(nf(s.avgDps, 1), "m per stroke")}${st(s.strokes.length, "strokes")}</div>
    ${s.track.length > 10 ? `<h2>Route</h2><svg class="plot" id="map" role="img" aria-label="Route, a heavier line where you were faster"></svg><p class="mute small" style="margin-top:6px">The ink runs heavier where you were faster.</p>` : ""}
    ${s.strokes.length > 5 ? `<h2>Split and rate</h2><div class="read num" id="read"></div><svg class="plot" id="chart" role="img" aria-label="Split and stroke rate by distance"></svg>` : ""}
    <h2>Hal's debrief</h2><div class="said">${d.good.map(x => `<p>${esc(x)}</p>`).join("")}${d.work.map(w => `<div><p><b>${esc(w.title)}</b></p><p>${esc(w.evidence)} Seen in ${Math.round(w.share * 100)}% of the session.</p><p class="mute">${esc(w.why)}</p><p>The fix: ${esc(w.fix)} ${esc(w.drill)}</p></div>`).join("") || (s.strokes.length < 20 ? "<p>Row at least 20 strokes and I'll have something useful to say.</p>" : "<p>No consistent faults. Keep doing exactly that.</p>")}${(s.notes ?? []).length ? `<div><p><b>Questions to look up</b></p>${s.notes.map(n => `<p>${esc(n)}</p>`).join("")}</div>` : ""}</div>
    ${tech.length > 5 ? `<h2>Drive sequence</h2><div class="seq">${[["Legs", 0, med("legs")], ["Body", med("body"), 1], ["Arms", med("arms"), 1]].map(([n, a, b]) => `<span>${n}</span><div><i style="left:${(a * 100).toFixed(0)}%;width:${((Math.min(b, 1) - a) * 100).toFixed(0)}%"></i></div>`).join("")}</div><p class="mute small" style="margin-top:8px">When each part moves, from catch to finish. From the unit's camera, ${tech.length} strokes.</p>` : ""}
    ${s.curve ? `<h2>Your stroke</h2><svg class="plot" viewBox="0 0 340 132" id="curve" role="img" aria-label="Average boat acceleration through the stroke"></svg><p class="mute small" style="margin-top:6px">Average boat acceleration, catch to catch, over your last ${Math.min(10, s.strokes.length)} strokes. A shallower dip means less check.</p>` : ""}
    ${s.pieces.length ? `<h2>Pieces</h2><table><thead><tr><th>Piece</th><th>Time</th><th>Split</th><th>Rate</th></tr></thead><tbody>${s.pieces.map(p => `<tr><td>${amountText(p.kind, p.amount)}${p.stopped ? " (stopped)" : ""}</td><td>${p.kind === "time" ? km(p.dist) : fmtTime(p.time)}</td><td>${sp(p.split)}</td><td>${nf(p.rate)}</td></tr>`).join("")}</tbody></table>` : ""}
    <h2>Every 500 m</h2><table><thead><tr><th>Metres</th><th>Time</th><th>Split</th><th>Rate</th></tr></thead><tbody>${s.splits.map((x, i) => `<tr><td>${Math.round(i * 500 + x.len).toLocaleString("en-GB")}</td><td>${fmtTime(x.time)}</td><td class="${x.split === best ? "best" : ""}">${sp(x.split)}</td><td>${nf(x.rate)}</td></tr>`).join("")}</tbody></table>
    ${s.laps?.length ? `<h2>Laps</h2><table><thead><tr><th>Lap</th><th>Metres</th><th>Time</th><th>Split</th></tr></thead><tbody>${s.laps.map((l, i) => `<tr><td>${i + 1}</td><td>${Math.round(l.len)}</td><td>${fmtTime(l.time)}</td><td>${sp(l.split)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${s.talk.length ? `<h2>What was said</h2><ol class="talk">${s.talk.map(x => `<li><time>${fmtTime(x.el)}</time><span class="${x.kind === "you" ? "you" : ""}">${esc(x.text)}</span></li>`).join("")}</ol>` : ""}
    ${PREVIEW ? "" : `<h2>Export</h2><div class="row">${s.source === "phone" && s.track.length > 1 ? '<button class="btn" data-a="tcx">TCX for Strava</button>' : ""}<button class="btn" data-a="csv">CSV</button></div>`}
    <button class="btn danger" data-a="del" style="margin-top:14px">Delete session</button>`;
  detail.hidden = false; detail.scrollTop = 0; morph($(".fig", detail), "snake"); ro?.disconnect(); ro = new ResizeObserver(charts); ro.observe(detail);
}

function charts() {
  const s = shown, map = $("#map", detail), ch = $("#chart", detail), cv = $("#curve", detail);
  if (map) {
    const W = map.clientWidth, HH = 190, t = s.track, k = Math.cos(t[0][1] * Math.PI / 180), xs = t.map(p => p[2] * k), ys = t.map(p => -p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, q = Math.min((W - 24) / (w || 1e-6), (HH - 24) / (h || 1e-6));
    const X = i => 12 + (xs[i] - x0) * q + (W - 24 - w * q) / 2, Y = i => 12 + (ys[i] - y0) * q + (HH - 24 - h * q) / 2, v = t.map(p => p[3]).filter(x => x > 1).sort((a, b) => a - b), lo = v[Math.floor(v.length * .05)] ?? 0, hi = v[Math.floor(v.length * .95)] ?? 1, n = Math.max(1, Math.floor(t.length / 260)); let o = "";
    for (let i = 0; i + 1 < t.length; i += n) { const j = Math.min(i + n, t.length - 1); o += `<path d="M${X(i).toFixed(1)} ${Y(i).toFixed(1)}L${X(j).toFixed(1)} ${Y(j).toFixed(1)}" stroke-width="${(2 + 8 * Math.min(1, Math.max(0, (t[i][3] - lo) / (hi - lo || 1)))).toFixed(1)}"/>`; }
    map.setAttribute("viewBox", `0 0 ${W} ${HH}`); map.style.height = `${HH}px`; map.innerHTML = `<g stroke="var(--ink)" stroke-linecap="round">${o}</g><circle cx="${X(0)}" cy="${Y(0)}" r="7" fill="var(--paper)" stroke="var(--ink)" stroke-width="3"/>`;
  }
  if (cv) { const c = s.curve, lo = Math.min(...c) - .3, hi = Math.max(...c) + .3, z = 112 + lo / (hi - lo) * 112, p = curvePath(c, lo, hi, 340, 112); cv.innerHTML = `<path d="${p}L340 ${z}L0 ${z}Z" fill="var(--ink)" opacity=".12"/><path d="M0 ${z}H340" stroke="var(--line)" stroke-width="1.500"/><path d="${p}" fill="none" stroke="var(--ink)" stroke-width="4" stroke-linejoin="round"/><text x="0" y="130">Catch</text><text x="340" y="130" text-anchor="end">Next catch</text>`; }
  if (ch) {
    const pts = s.strokes.filter(x => x.split && x.split < 240), W = ch.clientWidth, A = 120, B = 70, gap = 44, top = 24, L = 42, Hh = A + gap + B + 22; if (pts.length < 3) return void ch.remove();
    const X = d => L + d / s.dist * (W - L), q = (a, f) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * f)], sv = pts.map(p => p.split), rv = s.strokes.map(p => p.rate).filter(Boolean);
    const s0 = Math.floor(Math.min(...sv) / 5) * 5, s1 = Math.max(s0 + 10, Math.ceil(q(sv, .95) / 5) * 5), r0 = Math.floor(q(rv, .03) / 2) * 2 - 2, r1 = Math.ceil(Math.max(...rv) / 2) * 2 + 2, Ys = v => (Math.min(v, s1) - s0) / (s1 - s0) * A, Yr = v => A + gap + B - (Math.max(v, r0) - r0) / (r1 - r0) * B;
    const path = (a, f) => a.map((p, i) => `${i ? "L" : "M"}${X(p.dist).toFixed(1)} ${f(p).toFixed(1)}`).join(""), grid = (y, t) => `<path d="M${L} ${y}H${W}" stroke="var(--line)"/><text x="0" y="${y + 5}">${t}</text>`;
    ch.setAttribute("viewBox", `0 ${-top} ${W} ${Hh + top}`); ch.style.height = `${Hh + top}px`;
    ch.innerHTML = `<text class="k" x="${L}" y="-9">Split</text><text class="k" x="${L}" y="${A + gap - 9}">Rate</text>` + grid(0, fmtSplit(s0).slice(0, -2)) + grid(A, fmtSplit(s1).slice(0, -2)) + grid(A + gap, r1) + grid(A + gap + B, r0) + `<path d="${path(pts, p => Ys(p.split))}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/><path d="${path(s.strokes, p => Yr(p.rate))}" fill="none" stroke="var(--ink)" stroke-width="3" stroke-linejoin="round"/><text x="${L}" y="${Hh - 2}">0 m</text><text x="${W}" y="${Hh - 2}" text-anchor="end">${km(s.dist)}</text><path id="hair" stroke="var(--ink)" stroke-width="1.500"/>`;
    const rd = $("#read", detail), rest = () => { rd.innerHTML = `<span class="mute">Slide along to read</span>`; $("#hair", ch).setAttribute("d", ""); }; rest();
    ch.onpointermove = ch.onpointerdown = e => { const d = (e.clientX - ch.getBoundingClientRect().left - L) / (W - L) * s.dist, p = pts.reduce((a, b) => Math.abs(b.dist - d) < Math.abs(a.dist - d) ? b : a); $("#hair", ch).setAttribute("d", `M${X(p.dist)} 0V${A + gap + B}`); rd.innerHTML = `<span>${sp(p.split)}</span><span>${nf(p.rate, 1)} spm</span><span class="mute">${Math.round(p.dist)} m</span>`; };
    ch.onpointerleave = rest;
  }
}

async function share(name, type, text) {
  const f = new File([text], name, { type });
  try { if (navigator.canShare?.({ files: [f] })) return await navigator.share({ files: [f] }); } catch (e) { if (e.name === "AbortError") return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
detail.onclick = async e => {
  const b = e.target.closest("button"), a = b?.dataset.a, s = shown; if (!a) return; const n = `proteus-${new Date(s.date).toISOString().slice(0, 16).replace(/[:T]/g, "-")}`;
  if (a === "back") { detail.hidden = true; ro?.disconnect(); }
  if (a === "tcx") share(`${n}.tcx`, "application/xml", S.toTCX(s)); if (a === "csv") share(`${n}.csv`, "text/csv", S.toCSV(s));
  if (a === "del") {
    openSheet("Delete this session?", `<p class="mute">${km(s.dist)} from ${new Date(s.date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })} will be gone for good.</p><button class="btn go" data-yes>Delete session</button>`, "Keep it");
    sheet.onclick = async x => { if (!x.target.closest("[data-yes]")) return; await S.removeSession(s.id); sessions = await S.allSessions(); sheet.close(); detail.hidden = true; ro?.disconnect(); render(); };
  }
};

// ---------------------------------------------------------------- boot

function openAgain(tapped) { detail.hidden = true; ro?.disconnect(); tab = "row"; const p = playIntro(tapped); render(); view.scrollTop = 0; return p; }
// iPhones keep the app asleep instead of closing it, so coming back after half an hour counts as opening it.
let left = 0, worker = null;
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { left = Date.now(); return; }
  if (live) return; worker?.update().catch(() => {});
  if (left && Date.now() - left > 18e5 && cfg.intro && !PREVIEW && !sheet.open && $("#intro").hidden) openAgain();
});

render(); const opening = cfg.intro && !PREVIEW ? playIntro() : skipIntro();
S.allSessions().then(async a => {
  sessions = a; const cut = await S.readLive().catch(() => null);
  if (cut) { await S.saveSession(cut); await S.clearLive(); sessions = await S.allSessions(); render(); await opening; toast("Your last row was cut off. It's saved in the Log."); }
  if (!live) render();
}).catch(() => {});
if (cfg.gps) watchGPS();
setInterval(() => { if (!live) showGPS(); }, 2000);
if (cfg.voice) setTimeout(V.loadVoice, 1500);
if ("serviceWorker" in navigator && window.isSecureContext && location.hostname !== "localhost") {
  const had = navigator.serviceWorker.controller; let done = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !live && !done) { done = true; location.reload(); } });     // show an update straight away, but never during a row
  navigator.serviceWorker.register("sw.js").then(r => { worker = r; }).catch(() => {});
}
navigator.storage?.persist?.().catch(() => {});
