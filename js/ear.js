// The microphone side of "Hey Hal". Speech is understood on the phone by Vosk (Apache 2.0) and never recorded or sent anywhere.
import { Listener, VOCAB } from "./hear.js";
const DIR = new URL("../ear/", import.meta.url).href, MODEL = `${DIR}vosk-small-en-us-0.15.tar.gz`, clock = () => performance.now() / 1000;
let model = null, making = null, ctx = null, stream = null, rec = null, node = null, src = null, want = false, timer = 0, turn = 0;
export const ear = {
  state: "off", onchange: null, deaf: () => false,                       // state: off, loading, on, blocked (no microphone), failed. deaf: true while Hal's own answer would be heard
  on: { wake() {}, ask() {}, words() {}, text() {}, sleep() {} },
  get listening() { return this.state === "on"; }, get awake() { return listener.awake(clock()); },
  open(secs) { listener.open(clock(), secs); }, close() { listener.close(); },
  start, stop,
};
const listener = new Listener({ wake: () => ear.on.wake(), ask: () => ear.on.ask(), words: t => ear.on.words(t), text: t => ear.on.text(t), sleep: () => ear.on.sleep() });
const set = s => { if (ear.state !== s) { ear.state = s; ear.onchange?.(); } };
const load = () => making ??= (async () => {
  if (!window.Vosk) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = `${DIR}vosk-0.0.8.js`; s.onload = ok; s.onerror = () => { s.remove(); no(new Error("no recogniser")); }; document.head.append(s); });
  return model = await window.Vosk.createModel(MODEL, -1);
})().catch(e => { making = null; throw e; });

/** Call from a tap: iPhones ask for the microphone then. Resolves true once Hal can hear. */
async function start() {
  want = true; if (ear.state === "on" && stream?.active && ctx?.state === "running") return true; const mine = ++turn; quiet(); set("loading");
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("no microphone"), { name: "NotAllowedError" });
    ctx = new (window.AudioContext ?? window.webkitAudioContext)(); ctx.resume?.().catch(() => {});
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); if (mine !== turn) { s.getTracks().forEach(t => t.stop()); return false; } stream = s;
    await load(); if (mine !== turn) return false;
    rec = new model.KaldiRecognizer(ctx.sampleRate, JSON.stringify(VOCAB)); rec.on("partialresult", m => mine === turn && listener.partial(m.result.partial ?? "", clock())); rec.on("result", m => mine === turn && listener.result(m.result.text ?? "", clock()));
    src = ctx.createMediaStreamSource(stream); node = ctx.createScriptProcessor(4096, 1, 1); const r = rec, rate = ctx.sampleRate;
    node.onaudioprocess = e => { const x = new Float32Array(e.inputBuffer.getChannelData(0)); if (ear.deaf()) x.fill(0); try { r.acceptWaveformFloat(x, rate); } catch { /* closing */ } };
    src.connect(node); node.connect(ctx.destination);                     // nothing is written to the output, so the microphone isn't heard
    stream.getAudioTracks()[0].onended = () => { if (mine === turn && want) { quiet(); set("failed"); } };
    timer = setInterval(() => listener.tick(clock()), 500); set("on"); return true;
  } catch (e) { if (mine === turn) { quiet(); set(["NotAllowedError", "NotFoundError", "SecurityError"].includes(e.name) ? "blocked" : "failed"); } return false; }
}
function quiet() {
  clearInterval(timer); listener.close(); if (node) node.onaudioprocess = null; try { src?.disconnect(); node?.disconnect(); rec?.remove(); } catch { /* already gone */ }
  stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); ctx?.close?.().catch(() => {}); ctx = stream = rec = node = src = null;
}
function stop() { want = false; turn++; quiet(); set("off"); }
// iPhones cut the microphone when the app goes to the background.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && want && ear.state !== "loading" && !(stream?.active && ctx?.state === "running" && stream.getAudioTracks()[0]?.readyState === "live" && !stream.getAudioTracks()[0].muted)) start(); });
