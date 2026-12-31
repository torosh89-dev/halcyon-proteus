// Hal's voice: joins recorded phrases (voice/hal.bin, made by tools/record-voice.mjs) and plays them with no signal needed.
// Any line without a recording, or before the recordings are saved, uses the phone's own voice.
import { phrases } from "./script.js";

const DIR = "voice/", tts = window.speechSynthesis;
const HOT = 3;                                             // dB louder at full heat
let ctx = null, out = null, mic = false, clips = null, turn = 0, busyUntil = 0, playing = [], loading = null, decoded = new Map();
export const voice = { state: "off", pct: 0, onchange: null, last: "" };
const set = (state, pct = voice.pct) => { voice.state = state; voice.pct = pct; voice.onchange?.(); };

/** Fetch the recordings once, keep them for offline use, and drop older versions. */
async function pack(file, store) {
    let blob; const saved = window.caches ?? null, find = async (url, name) => (await (await saved?.open(name))?.match(url));
    let idx; try { idx = await (await fetch(`${DIR}${file}.json`, { cache: "no-cache" })).json(); await (await saved?.open(`${store}-index`))?.put(`${DIR}${file}.json`, new Response(JSON.stringify(idx))); }
    catch { idx = await (await find(`${DIR}${file}.json`, `${store}-index`))?.json(); }
    if (!idx) throw new Error("no recordings");
    const name = `${store}-${idx.v}`, url = `${DIR}${file}.bin?v=${idx.v}`; let r = await find(url, name);
    if (!r) {
      if (!clips) set("loading", 0); const net = await fetch(url); if (!net.ok) throw new Error(`recordings: ${net.status}`);
      const parts = []; let n = 0; const rd = net.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; const p = Math.floor(n / idx.size * 100); if (!clips && p !== voice.pct) set("loading", Math.min(99, p)); }
      blob = new Blob(parts); if (blob.size !== idx.size) throw new Error("recordings arrived incomplete");
      try { await (await saved?.open(name))?.put(url, new Response(blob)); } catch { /* storage full: works until the app closes */ }
    } else blob = await r.blob();
    for (const k of await saved?.keys() ?? []) if (k.startsWith(`${store}-`) && k !== name && k !== `${store}-index`) await saved.delete(k);
    return Object.fromEntries(Object.entries(idx.clips).map(([p, [at, n]]) => [p, { blob, at, n }]));
}
export const loadVoice = () => loading ??= (async () => {
  try { clips = await pack("hal", "halvoice"); set("ready", 100); } catch { clips = null; loading = null; return set("off", 0); }
  try { clips = { ...await pack("race", "halrace"), ...clips }; } catch { loading = null; }                 // tried again at the next start; the phone's voice reads those lines until then
})();

/** iPhones only allow sound that a tap has unlocked, so call this from one. */
export function unlock() {
  const AC = window.AudioContext ?? window.webkitAudioContext;
  if (AC && !ctx) ctx = new AC();
  audioMode(mic ? "play-and-record" : "playback"); ctx?.resume?.().catch(() => {});
  if (ctx) { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 24000); s.connect(ctx.destination); s.start(); }
  tts?.speak(new SpeechSynthesisUtterance(" ")); loadVoice();
}
/** While the microphone is open for "Hey Hal", Hal's voice has to share the speaker with it. */
export function shareMic(on) { mic = on; audioMode(on ? "play-and-record" : "playback"); }
/** "playback" is heard with the ring switch on silent; listening needs "auto" so the microphone works. */
export function audioMode(m) { try { if (navigator.audioSession) navigator.audioSession.type = m; } catch { /* older iPhones */ } }

async function clip(p) {
  const hit = decoded.get(p); if (hit) return hit;
  const { blob, at, n } = clips[p], b = await ctx.decodeAudioData(await blob.slice(at, at + n).arrayBuffer()), a = b.getChannelData(0), lim = 0.012;
  let s = 0, e = a.length - 1; while (s < e && Math.abs(a[s]) < lim) s++; while (e > s && Math.abs(a[e]) < lim) e--;
  const pad = b.sampleRate * 0.012, from = Math.max(0, s - pad) / b.sampleRate, res = { b, from, len: Math.min(a.length, e + pad * 3) / b.sampleRate - from };
  if (decoded.size > 150) decoded.delete(decoded.keys().next().value); decoded.set(p, res); return res;
}
/** True while Hal is talking, and just after. */
export const talking = () => !!tts?.speaking || !!ctx && ctx.currentTime < busyUntil + 0.25;
/** Louder and quicker when he's fired up, softer when he's calm. The compressor stops loud words from crackling. */
function output(heat) {
  if (!out) { out = ctx.createGain(); const c = ctx.createDynamicsCompressor(); c.threshold.value = -8; c.ratio.value = 8; c.attack.value = 0.003; c.release.value = 0.15; out.connect(c).connect(ctx.destination); }
  const g = ctx.createGain(); g.gain.value = 10 ** ((heat > 0 ? heat * HOT : heat * 2) / 20); g.connect(heat > 0 ? out : ctx.destination); return g;
}
export function hush() { turn++; for (const s of playing) try { s.stop(); } catch { /* already ended */ } playing = []; busyUntil = 0; tts?.cancel(); }

const pickVoice = () => { const v = tts?.getVoices() ?? []; return v.find(x => x.lang === "en-GB" && /daniel|ryan|george/i.test(x.name)) ?? v.find(x => x.lang === "en-GB") ?? v.find(x => x.lang.startsWith("en")); };
function phoneVoice(text, heat) { voice.last = "phone"; if (!tts) return; const u = new SpeechSynthesisUtterance(text); u.lang = "en-GB"; const v = pickVoice(); if (v) u.voice = v; u.rate = 1.08 + heat * 0.1; u.pitch = 1 + heat * 0.12; tts.speak(u); }

let line = Promise.resolve();
/** heat: -1 (calm) to 1 (fired up). */
export function speak(text, urgent, heat = 0) {
  if (urgent) hush(); const mine = turn;
  return line = line.then(async () => {
    if (mine !== turn) return;
    const want = clips && ctx ? phrases(text) : []; let got = null;
    if (want.length && want.every(p => clips[p])) try { if (ctx.state !== "running") await Promise.race([ctx.resume(), new Promise(r => setTimeout(r, 300))]); if (ctx.state === "running") got = await Promise.all(want.map(clip)); } catch { got = null; }
    if (mine !== turn) return;
    if (!got) { const wait = ctx ? busyUntil - ctx.currentTime : 0; if (wait > 0 && ctx.state === "running") await new Promise(r => setTimeout(r, wait * 1000)); if (mine === turn) phoneVoice(text, heat); return; }
    let t = Math.max(ctx.currentTime + 0.02, busyUntil + 0.25); voice.last = "recorded"; const to = output(heat), fast = heat > 0 ? 1 + heat * 0.05 : 1 + heat * 0.02, gap = heat > 0 ? 1 - heat * 0.4 : 1 - heat * 0.3;
    got.forEach((c, i) => { const s = ctx.createBufferSource(); s.buffer = c.b; s.playbackRate.value = fast; s.connect(to); s.start(t, c.from, c.len); playing.push(s); s.onended = () => { playing = playing.filter(x => x !== s); }; t += c.len / fast + (i === got.length - 1 ? 0 : /[.!?]$/.test(want[i]) ? 0.24 * gap : want[i].endsWith(",") ? 0.07 : 0.02); });
    busyUntil = t;
  }).catch(() => {});
}
