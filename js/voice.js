// Hal's voice: joins recorded phrases (voice/hal.bin, made by tools/record-voice.mjs) and plays them with no signal needed.
// Any line without a recording, or before the recordings are saved, uses the phone's own voice.
import { phrases } from "./script.js";

const DIR = "voice/", tts = window.speechSynthesis;
let ctx = null, clips = null, blob = null, turn = 0, busyUntil = 0, playing = [], loading = null, decoded = new Map();
export const voice = { state: "off", pct: 0, onchange: null, last: "", before: null };      // before(): called ahead of every line, to turn the microphone off
let pending = 0, phoneUntil = 0; const secs = () => performance.now() / 1000;
/** Is any of Hal's voice still coming, or about to? */
export const talking = () => pending > 0 || (ctx?.state === "running" && busyUntil > ctx.currentTime) || (!!tts?.speaking && secs() < phoneUntil);
/** Bluetooth and some phones play sound a little late. */
export const lag = () => Math.min(ctx?.outputLatency || 0, 0.6);
const set = (state, pct = voice.pct) => { voice.state = state; voice.pct = pct; voice.onchange?.(); };

/** Fetch the recordings once, keep them for offline use, and drop older versions. */
export const loadVoice = () => loading ??= (async () => {
  try {
    const saved = window.caches ?? null, find = async (url, name) => (await (await saved?.open(name))?.match(url));
    let idx; try { idx = await (await fetch(`${DIR}hal.json`, { cache: "no-cache" })).json(); await (await saved?.open("halvoice-index"))?.put(`${DIR}hal.json`, new Response(JSON.stringify(idx))); }
    catch { idx = await (await find(`${DIR}hal.json`, "halvoice-index"))?.json(); }
    if (!idx) throw new Error("no recordings");
    const name = `halvoice-${idx.v}`, url = `${DIR}hal.bin?v=${idx.v}`; let r = await find(url, name);
    if (!r) {
      set("loading", 0); const net = await fetch(url); if (!net.ok) throw new Error(`recordings: ${net.status}`);
      const parts = []; let n = 0; const rd = net.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; const p = Math.floor(n / idx.size * 100); if (p !== voice.pct) set("loading", Math.min(99, p)); }
      blob = new Blob(parts); if (blob.size !== idx.size) throw new Error("recordings arrived incomplete");
      try { await (await saved?.open(name))?.put(url, new Response(blob)); } catch { /* storage full: works until the app closes */ }
    } else blob = await r.blob();
    clips = idx.clips; set("ready", 100);
    for (const k of await saved?.keys() ?? []) if (k.startsWith("halvoice-") && k !== name && k !== "halvoice-index") await saved.delete(k);
  } catch { blob = clips = null; loading = null; set("off", 0); }
})();

/** iPhones only allow sound that a tap has unlocked, so call this from one. */
export function unlock() {
  const AC = window.AudioContext ?? window.webkitAudioContext;
  if (AC && !ctx) ctx = new AC();
  audioMode("playback"); ctx?.resume?.().catch(() => {});
  if (ctx) { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 24000); s.connect(ctx.destination); s.start(); }
  tts?.speak(new SpeechSynthesisUtterance(" ")); loadVoice();
}
/** "playback" is heard with the ring switch on silent; listening needs "auto" so the microphone works. */
export function audioMode(m) { try { if (navigator.audioSession) navigator.audioSession.type = m; } catch { /* older iPhones */ } }

async function clip(p) {
  const hit = decoded.get(p); if (hit) return hit;
  const [at, n] = clips[p], b = await ctx.decodeAudioData(await blob.slice(at, at + n).arrayBuffer()), a = b.getChannelData(0), lim = 0.012;
  let s = 0, e = a.length - 1; while (s < e && Math.abs(a[s]) < lim) s++; while (e > s && Math.abs(a[e]) < lim) e--;
  const pad = b.sampleRate * 0.012, from = Math.max(0, s - pad) / b.sampleRate, out = { b, from, len: Math.min(a.length, e + pad * 3) / b.sampleRate - from };
  if (decoded.size > 150) decoded.delete(decoded.keys().next().value); decoded.set(p, out); return out;
}
export function hush() { turn++; for (const s of playing) try { s.stop(); } catch { /* already ended */ } playing = []; busyUntil = phoneUntil = 0; tts?.cancel(); }

const pickVoice = () => { const v = tts?.getVoices() ?? []; return v.find(x => x.lang === "en-GB" && /daniel|ryan|george/i.test(x.name)) ?? v.find(x => x.lang === "en-GB") ?? v.find(x => x.lang.startsWith("en")); };
function phoneVoice(text) { voice.last = "phone"; if (!tts) return; const u = new SpeechSynthesisUtterance(text); u.lang = "en-GB"; const v = pickVoice(); if (v) u.voice = v; u.rate = 1.08; phoneUntil = Math.max(phoneUntil, secs()) + 2.5 + text.split(/\s+/).length * 0.5; tts.speak(u); }

let line = Promise.resolve();
export function speak(text, urgent) {
  if (urgent) hush(); const mine = turn, off = voice.before?.(); pending++;
  return line = line.then(async () => {
    await off; if (mine !== turn) return;
    const want = clips && ctx ? phrases(text) : []; let got = null;
    if (want.length && want.every(p => clips[p])) try { if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 300))]); if (ctx.state === "running") got = await Promise.all(want.map(clip)); } catch { got = null; }
    if (mine !== turn) return;
    if (!got) { const wait = ctx ? busyUntil - ctx.currentTime : 0; if (wait > 0 && ctx.state === "running") await new Promise(r => setTimeout(r, wait * 1000)); if (mine === turn) phoneVoice(text); return; }
    let t = Math.max(ctx.currentTime + 0.02, busyUntil + 0.25); voice.last = "recorded";
    got.forEach((c, i) => { const s = ctx.createBufferSource(); s.buffer = c.b; s.connect(ctx.destination); s.start(t, c.from, c.len); playing.push(s); s.onended = () => { playing = playing.filter(x => x !== s); }; t += c.len + (i === got.length - 1 ? 0 : /[.!?]$/.test(want[i]) ? 0.24 : want[i].endsWith(",") ? 0.07 : 0.02); });
    busyUntil = t;
  }).catch(() => {}).finally(() => { pending--; });
}
