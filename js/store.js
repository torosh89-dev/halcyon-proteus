// Saved sessions (on this phone only), settings, and import/export.
import { summarise } from "./session.js";

const mem = new Map();                                // fallback if storage is blocked
let dbp;
const open = () => dbp ??= new Promise(res => {
  try {
    const r = indexedDB.open("proteus", 2);
    r.onupgradeneeded = () => { const d = r.result, has = d.objectStoreNames; if (!has.contains("sessions")) d.createObjectStore("sessions", { keyPath: "id" }); if (!has.contains("live")) d.createObjectStore("live"); if (!has.contains("film")) d.createObjectStore("film"); };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); }; r.onerror = () => res(null);
  } catch { res(null); }
});
const run = async (store, mode, fn) => {
  const db = await open(); if (!db) return undefined;
  return new Promise((ok, no) => { const tx = db.transaction(store, mode), q = fn(tx.objectStore(store)); tx.oncomplete = () => ok(q?.result); tx.onerror = tx.onabort = () => no(tx.error); });
};
export const persistent = async () => !!(await open());
export const saveSession = async s => { if (await open()) await run("sessions", "readwrite", o => o.put(s)); else mem.set(s.id, s); };
export const allSessions = async () => ((await open()) ? await run("sessions", "readonly", o => o.getAll()) : [...mem.values()]).sort((a, b) => b.date - a.date);
// Films are kept in pieces, so one cut short by a flat battery still plays.
const pieces = id => IDBKeyRange.bound([id, 0], [id, Infinity]);
export const addFilm = async (id, n, blob) => { if (!await open()) throw new Error("no storage"); return run("film", "readwrite", o => o.put(blob, [id, n])); };
export const readFilm = async id => { const a = await open() ? await run("film", "readonly", o => o.getAll(pieces(id))) : []; return a.length ? new Blob(a, { type: a[0].type }) : null; };
export const removeFilm = async id => { if (await open()) await run("film", "readwrite", o => o.delete(pieces(id))); };
export const removeSession = async id => { await removeFilm(id).catch(() => {}); if (await open()) await run("sessions", "readwrite", o => o.delete(id)); else mem.delete(id); };
export const saveLive = s => run("live", "readwrite", o => o.put(s, "now"));
export const readLive = () => run("live", "readonly", o => o.get("now"));
export const clearLive = () => run("live", "readwrite", o => o.delete("now"));

const DEFAULTS = { theme: "day", voice: true, intro: true, chat: "normal", callEvery: 30, window: 3, autoExplain: true, rate: 0, split: 0, fields: ["dist", "time", "dps", "ratio"], workout: null, custom: null, gps: false, tip: false, mode: "row", course: { buoys: [], finish: null }, courses: [], arrow: true, turnAt: 5, cox: false, camera: false, film: true, lens: "user", mood: 2, plan: [], race: 0, notes: [], debrief: true, ear: false };
export const settings = (() => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("proteus") || "{}") }; } catch { return { ...DEFAULTS }; } })();
/** Every marked course is kept by name. The one in use is settings.course; keeping it updates its place in the list. */
export const blankCourse = (name = "") => ({ id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, buoys: [], finish: null });
export const courseName = c => c.name || "My beach";
const marked = c => c.buoys.length || c.finish || c.name;
export const dropCourse = id => { const courses = settings.courses.filter(c => c.id !== id); keep({ courses }); if (settings.course.id === id) keep({ course: courses[0] ?? blankCourse() }); };
export const keep = patch => { if (patch.course) { const c = patch.course.id ? patch.course : { ...patch.course, id: blankCourse().id }, had = settings.courses.some(x => x.id === c.id); patch = { ...patch, course: c, courses: had ? settings.courses.map(x => x.id === c.id ? c : x) : marked(c) ? [...settings.courses, c] : settings.courses }; } Object.assign(settings, patch); try { localStorage.setItem("proteus", JSON.stringify(settings)); } catch { /* private mode */ } };

if (!settings.course.id && marked(settings.course)) keep({ course: settings.course });       // a course marked before beaches had names

/** Beaches as a file, to move to another phone or keep safe. */
export const packBeaches = () => JSON.stringify({ proteus: "beaches", v: 1, courses: settings.courses }, null, 1);
/** Adds the beaches in a backup to the ones here and returns how many were new. Never replaces one: a different version of the same beach comes in as a copy. Throws if it isn't a backup. */
export function restoreBeaches(text) {
  const j = JSON.parse(text); if (j?.proteus !== "beaches" || !Array.isArray(j.courses)) throw new Error("not a backup");
  const at = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180, num = (o, ...k) => Object.fromEntries(k.filter(x => Number.isFinite(o[x])).map(x => [x, o[x]])), same = c => JSON.stringify([c.buoys.map(b => [b.lat, b.lon, b.type, b.side, b.seen]), c.finish && [c.finish.lat, c.finish.lon]]);
  const clean = j.courses.slice(0, 200).filter(c => c && Array.isArray(c.buoys)).map(c => ({ id: /^[a-z0-9]{4,24}$/.test(c.id) ? c.id : blankCourse().id, name: String(c.name ?? "").slice(0, 30), finish: at(c.finish) ? num(c.finish, "lat", "lon", "acc") : null, buoys: c.buoys.slice(0, 60).filter(at).map(b => ({ ...num(b, "lat", "lon", "acc", "seen", "n"), ...(b.est === true && { est: true }), ...(["turn", "slalom"].includes(b.type) && { type: b.type }), ...(["stroke", "bow"].includes(b.side) && { side: b.side }) })) })).filter(marked);
  let n = 0; for (const c of clean) { const mine = settings.courses.find(x => x.id === c.id); if (mine && same(mine) === same(c)) continue; if (mine) { c.id = blankCourse().id; c.name = `${courseName(c)} (copy)`.slice(0, 36); } settings.courses = [...settings.courses, c]; n++; }
  if (n) keep(settings.courses.some(c => c.id === settings.course.id) || marked(settings.course) ? {} : { course: settings.courses.at(-1) }); return n;
}

// ---------------------------------------------------------------- export

export function toTCX(s) {
  const iso = sec => new Date(s.date + sec * 1000).toISOString(); let i = 0;
  const pts = s.track.map(([t, lat, lon, v, d]) => {
    while (i < s.strokes.length - 1 && s.strokes[i + 1].t - (s.strokes[0].t - s.strokes[0].el) <= t) i++;
    const c = s.strokes[i]?.rate;
    return `<Trackpoint><Time>${iso(t)}</Time><Position><LatitudeDegrees>${lat}</LatitudeDegrees><LongitudeDegrees>${lon}</LongitudeDegrees></Position><DistanceMeters>${d}</DistanceMeters>${c ? `<Cadence>${Math.round(c)}</Cadence>` : ""}<Extensions><TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2"><Speed>${v}</Speed></TPX></Extensions></Trackpoint>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"><Activities><Activity Sport="Other"><Id>${iso(0)}</Id>
<Lap StartTime="${iso(0)}"><TotalTimeSeconds>${s.time.toFixed(1)}</TotalTimeSeconds><DistanceMeters>${s.dist.toFixed(1)}</DistanceMeters><Calories>0</Calories><Intensity>Active</Intensity><TriggerMethod>Manual</TriggerMethod><Track>
${pts}
</Track></Lap><Notes>Rowing, recorded with Halcyon Proteus</Notes></Activity></Activities></TrainingCenterDatabase>`;
}
export function toCSV(s) {
  const k = ["n", "el", "rate", "split", "dist", "dps", "drive", "rec", "ratio", "peak", "check"];
  return ["number,elapsed_s,rate_spm,split_s,distance_m,distance_per_stroke,drive_s,recovery_s,ratio,peak_accel,catch_check", ...s.strokes.map(x => k.map(c => x[c] ?? "").join(","))].join("\n");
}

// ---------------------------------------------------------------- import strokes.csv from the Proteus unit

export function fromProteusCSV(text, date) {
  const rows = text.trim().split(/\r?\n/).map(l => l.split(",")), head = rows.shift();
  if (!["number", "elapsed_s", "rate_spm", "distance_m"].every(c => head.includes(c)) || !rows.length) throw new Error("That isn't a strokes.csv from a Proteus unit.");
  const col = (r, c) => { const v = parseFloat(r[head.indexOf(c)]); return Number.isFinite(v) ? v : null; };
  const strokes = rows.map(r => {
    const good = (col(r, "coverage") ?? 0) >= 0.6;
    return { n: col(r, "number"), t: col(r, "elapsed_s"), el: col(r, "elapsed_s"), rate: col(r, "rate_spm"), split: col(r, "split_s"), dist: col(r, "distance_m"), dps: col(r, "distance_per_stroke"), drive: col(r, "drive_s"), rec: col(r, "recovery_s"), ratio: col(r, "ratio"), peak: col(r, "peak_accel"), check: null,
      tech: good ? { body: col(r, "body_open_start"), arms: col(r, "arms_bend_start"), legs: col(r, "legs_done"), lean: col(r, "lateral_lean_deg"), torso: col(r, "finish_torso_deg") } : null };
  }).filter(x => x.rate !== null && x.el !== null && x.dist !== null);
  const z = strokes.at(-1);
  return summarise({ id: `unit-${date}-${strokes.length}`, date, source: "unit", time: z.el, dist: z.dist, strokes, track: [], pieces: [], laps: [], talk: [], notes: [], targets: {}, curve: null });
}
