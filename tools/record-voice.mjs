// Records Hal's phrases with the free Kokoro voice model and packs them into voice/hal.bin + voice/hal.json.
// Usage:  node tools/record-voice.mjs <work folder> [--voice bm_fable] [--limit N] [--lines "a line|another line"] [--shard 1/4] [--no-pack]
//   The race plan and race moods:  --race   (makes voice/race.bin)
//   A separate set of recordings:  --phrases <file, one phrase a line> --out <path without an ending>
// The work folder needs:  npm install kokoro-js@1.2.1 @breezystack/lamejs@1.2.7   (keep it outside the app)
// Safe to stop and restart: finished phrases are kept in the work folder.
import { pathToFileURL } from "node:url"; import { createHash } from "node:crypto"; import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"; import { dirname, join, resolve } from "node:path"; import os from "node:os";
import { catalogue, pace, phrases, raceCatalogue, reading } from "../js/script.js";
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, work = resolve(args[0] ?? "."), voice = opt("voice", "bm_fable"), RATE = 24000, KBPS = 40;
const load = f => import(pathToFileURL(join(work, "node_modules", f)).href);
const dir = join(work, "clips", voice); mkdirSync(dir, { recursive: true });
const file = p => join(dir, `${createHash("sha256").update(reading(p) + (/[a-z0-9]$/.test(p) ? "~" : "") + (pace(p) === 1 ? "" : `@${pace(p)}`)).digest("hex").slice(0, 20)}.mp3`);
const own = opt("phrases"), race = args.includes("--race"), all = race ? raceCatalogue() : own ? readFileSync(own, "utf8").split("\n").filter(Boolean) : catalogue(), lines = opt("lines"), wanted = lines ? [...new Set(lines.split("|").flatMap(phrases))] : all.slice(0, +opt("limit", all.length));
const [part, of] = opt("shard", "1/1").split("/").map(Number), todo = wanted.filter((p, i) => i % of === part - 1 && !existsSync(file(p)));
if (todo.length) {
  try { os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ }
  const { KokoroTTS } = await load("kokoro-js/dist/kokoro.js"), { Mp3Encoder: Mp3 } = await load("@breezystack/lamejs/dist/lamejs.js");
  const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "fp32", device: "cpu" }), t0 = Date.now(); let n = 0;
  for (const p of todo) {
    const a = (await tts.generate(reading(p), { voice, speed: pace(p) })).audio; let pk = 0, s = 0, e = a.length - 1; for (const x of a) pk = Math.max(pk, Math.abs(x)); if (pk < 0.05) throw new Error(`silent recording: ${p}`);
    while (Math.abs(a[s]) < pk * 0.02) s++; while (Math.abs(a[e]) < pk * 0.02) e--; s = Math.max(0, s - 480); e = Math.min(a.length, e + 1200);
    let sq = 0, m = 0; for (let i = s; i < e; i++) if (Math.abs(a[i]) > pk * 0.1) { sq += a[i] ** 2; m++; } const gain = Math.min(0.16 / Math.sqrt(sq / m), 0.95 / pk);      // even loudness, no clipping
    const pcm = new Int16Array(e - s); for (let i = s; i < e; i++) pcm[i - s] = a[i] * gain * 32767;
    const enc = new Mp3(1, RATE, KBPS); writeFileSync(`${file(p)}.part`, Buffer.concat([Buffer.from(enc.encodeBuffer(pcm)), Buffer.from(enc.flush())])); renameSync(`${file(p)}.part`, file(p));
    if (++n % 25 === 0 || n === todo.length) console.log(`${n}/${todo.length} recorded, ${((Date.now() - t0) / n / 1000).toFixed(1)}s each, about ${Math.ceil((Date.now() - t0) / n * (todo.length - n) / 6e4)} min left`);
  }
}
if (!args.includes("--no-pack")) {
  const clips = {}, parts = []; let at = 0; for (const p of [...new Set([...wanted, ...all])]) if (existsSync(file(p))) { const b = readFileSync(file(p)); clips[p] = [at, b.length]; parts.push(b); at += b.length; }
  const bin = Buffer.concat(parts), out = opt("out") ? resolve(opt("out")) : join(import.meta.dirname, race ? "../voice/race" : "../voice/hal"); mkdirSync(dirname(out), { recursive: true });
  writeFileSync(`${out}.bin`, bin); writeFileSync(`${out}.json`, JSON.stringify({ v: createHash("sha256").update(bin).digest("hex").slice(0, 10), voice, size: bin.length, clips }));
  console.log(`${out}.bin: ${parts.length} of ${all.length} phrases, ${(bin.length / 1e6).toFixed(1)} MB`);
}
