// The microphone side of "Hey Hal". Speech is understood on the phone by Vosk (Apache 2.0) and never recorded or sent anywhere.
import { DEBRIEF_VOCAB, Listener, VOCAB } from "./hear.js";
const DIR = new URL("../ear/", import.meta.url).href, MODEL = `${DIR}vosk-small-en-us-0.15.tar.gz`, SIZE = 41137716, clock = () => performance.now() / 1000;
let model = null, making = null, ctx = null, stream = null, rec = null, node = null, src = null, want = false, timer = 0, turn = 0, list = VOCAB;
export const ear = {
  state: "off", pct: null, onchange: null, deaf: () => false,                       // state: off, loading, on, blocked (no microphone), failed. deaf: true while Hal's own answer would be heard
  on: { wake() {}, ask() {}, words() {}, text() {}, sleep() {} },
  get listening() { return this.state === "on"; }, get awake() { return listener.awake(clock()); },
  open(secs) { listener.open(clock(), secs); }, close() { listener.close(); },
  /** Listen for the words of a debrief (true) or of a row. */
  debrief(yes) { const l = yes ? DEBRIEF_VOCAB : VOCAB; if (l === list) return; list = l; if (ear.state === "on" && rec) tune(); },
  start, stop,
};
const listener = new Listener({ wake: () => ear.on.wake(), ask: () => ear.on.ask(), words: t => ear.on.words(t), text: t => ear.on.text(t), sleep: () => ear.on.sleep() });
const set = s => { if (ear.state !== s) { ear.state = s; ear.onchange?.(); } };
const load = () => making ??= (async () => {
  if (!window.Vosk) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = `${DIR}vosk-0.0.8.js`; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("no recogniser")); }; document.head.append(s); });
  // The recogniser never says if its download fails, so fetch the words here first, then hand them over through the offline cache.
  const store = window.caches ? await caches.open("halear").catch(() => null) : null; let ready = false; try { ready = localStorage.earReady === MODEL; } catch { /* private browsing */ }
  if (!ready) {
    const r = await fetch(MODEL); if (!r.ok) throw new Error(`words: ${r.status}`); const parts = [], rd = r.body.getReader(); let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; const p = Math.min(99, Math.floor(n / SIZE * 100)); if (p !== ear.pct) { ear.pct = p; ear.onchange?.(); } }
    if (n !== SIZE) throw new Error("words cut short"); await store?.put(MODEL, new Response(new Blob(parts))).catch(() => {});
  }
  let late; ear.pct = null; ear.onchange?.();
  try {
    model = await Promise.race([window.Vosk.createModel(MODEL, -1), new Promise((_, no) => { late = setTimeout(() => no(new Error("too slow")), 90000); })]); try { localStorage.earReady = MODEL; } catch { /* checked again next time */ } return model;
  } catch (e) { try { delete localStorage.earReady; } catch { /* nothing kept */ } throw e; } finally { clearTimeout(late); await store?.delete(MODEL).catch(() => {}); }
})().catch(e => { making = null; throw e; });

/** Call from a tap: iPhones ask for the microphone then. Resolves true once Hal can hear. */
async function start() {
  want = true; if (ear.state === "on" && stream?.active && ctx?.state === "running") return true; const mine = ++turn; quiet(); set("loading");
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("no microphone"), { name: "NotAllowedError" });
    ctx = new (window.AudioContext ?? window.webkitAudioContext)(); ctx.resume?.().catch(() => {});
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); if (mine !== turn) { s.getTracks().forEach(t => t.stop()); return false; } stream = s;
    await load(); if (mine !== turn) return false;
    tune();
    src = ctx.createMediaStreamSource(stream); node = ctx.createScriptProcessor(4096, 1, 1); const rate = ctx.sampleRate;
    node.onaudioprocess = e => { const x = new Float32Array(e.inputBuffer.getChannelData(0)); if (ear.deaf()) x.fill(0); try { rec.acceptWaveformFloat(x, rate); } catch { /* closing */ } };
    src.connect(node); node.connect(ctx.destination);                     // nothing is written to the output, so the microphone isn't heard
    stream.getAudioTracks()[0].onended = () => { if (mine === turn && want) { quiet(); set("failed"); } };
    timer = setInterval(() => listener.tick(clock()), 500); set("on"); wakeUp(); return true;
  } catch (e) { if (mine === turn) { quiet(); set(["NotAllowedError", "NotFoundError", "SecurityError"].includes(e.name) ? "blocked" : "failed"); } return false; }
}
/** A recogniser for the words expected now. */
function tune() {
  const old = rec, r = rec = new model.KaldiRecognizer(ctx.sampleRate, JSON.stringify(list)); r.on("partialresult", m => r === rec && listener.partial(m.result.partial ?? "", clock())); r.on("result", m => r === rec && listener.result(m.result.text ?? "", clock()));
  try { old?.remove(); } catch { /* already gone */ }
}
/** Away from a tap an iPhone may leave the microphone's audio paused, so Hal would look as if he's listening and hear nothing. Try, then wait for a tap. */
function wakeUp() {
  const c = ctx; if (!c) return; const go = () => { if (c !== ctx || c.state === "running") return off(); c.resume().catch(() => {}); }, off = () => { document.removeEventListener("pointerup", go, true); if (c === ctx) c.onstatechange = again; }, again = () => { if (c === ctx && want && c.state !== "running" && c.state !== "closed") { document.addEventListener("pointerup", go, true); go(); } };
  c.onstatechange = again; again();
}
function quiet() {
  clearInterval(timer); listener.close(); if (node) node.onaudioprocess = null; try { src?.disconnect(); node?.disconnect(); rec?.remove(); } catch { /* already gone */ }
  stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); ctx?.close?.().catch(() => {}); ctx = stream = rec = node = src = null;
}
function stop() { want = false; turn++; quiet(); set("off"); }
// iPhones cut the microphone when the app goes to the background.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && want && ear.state !== "loading" && !(stream?.active && ctx?.state === "running" && stream.getAudioTracks()[0]?.readyState === "live" && !stream.getAudioTracks()[0].muted)) start(); });
