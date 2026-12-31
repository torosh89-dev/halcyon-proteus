// Marking buoys from the beach: spotting them in pictures, placing them from several spots, and telling turning buoys from slalom buoys.
import test from "node:test";
import assert from "node:assert/strict";
import { spot, snap, steady, guess } from "../js/spot.js";
import { aim, locate, sortCourse, readExif } from "../js/fix.js";
import { project, unproject } from "../js/course.js";

const at = { lat: 50.7, lon: -1.9 }, rad = Math.PI / 180, wrap = a => ((a + 540) % 360 + 360) % 360 - 180;
const dice = (seed = 1) => { const u = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; return { u, g: s => s * Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(6.2832 * u()) }; };

/** A made-up beach picture: sky, a choppy sea with white glitter, and whatever is asked for. things: [{x, y (waterline), w, h, rgb}] */
function beach(things, { W = 960, H = 540, sea = 250, seed = 3, dx = 0, dy = 0, glitter = 260 } = {}) {
  const r = dice(seed), data = new Uint8ClampedArray(W * H * 4), put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 4; for (let k = 0; k < 3; k++) data[i + k] = c[k] + r.g(4); data[i + 3] = 255; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = y >= sea + dy, f = (y - sea) / H, wave = s ? 14 * Math.sin(x / 9 + y * 1.7) * Math.min(1, f * 6 + 0.2) : 0; put(x, y, s ? [48 + 50 * f + wave, 92 + 40 * f + wave, 118 + wave] : [176, 200, 222]); }
  for (let k = 0; k < glitter; k++) { const x = Math.floor(r.u() * W), y = Math.floor(sea + 3 + r.u() * (H - sea - 3)), w = 1 + Math.floor(r.u() * 5); for (let i = 0; i < w; i++) put(x + i, y, [236, 240, 242]); }
  for (const t of things) for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) put(Math.round(t.x - t.w / 2 + x + dx), t.y - t.h + y + dy, t.band && y > t.h * 0.4 && y < t.h * 0.4 + 2 ? [240, 240, 240] : t.rgb);
  return { data, width: W, height: H };
}
const O = [238, 104, 32], Y = [240, 214, 40], P = [226, 60, 130], BUOYS = [{ x: 300, y: 300, w: 13, h: 30, rgb: O, band: true }, { x: 480, y: 276, w: 7, h: 15, rgb: O }, { x: 610, y: 268, w: 5, h: 10, rgb: O }];
const near = (f, b) => Math.abs(f.x - b.x) < 2.5 && Math.abs(f.y - b.y) < 3 && Math.abs(f.h - b.h) < 5;

test("finds tall buoys of any strong colour on a glittering sea", () => {
  for (const rgb of [O, Y, P, [206, 34, 40], [60, 190, 60]]) for (const seed of [1, 2, 3]) {
    const b = BUOYS.map(x => ({ ...x, rgb })), f = spot(beach(b, { seed })); assert.equal(f.length, 3, `${rgb}: ${JSON.stringify(f)}`); f.forEach((x, i) => assert.ok(near(x, b[i]), JSON.stringify(x)));
  }
});
test("leaves out boats, swimmers' caps, kites and an empty sea", () => {
  const junk = [{ x: 200, y: 290, w: 60, h: 9, rgb: [210, 40, 40] }, { x: 700, y: 300, w: 4, h: 3, rgb: O }, { x: 800, y: 120, w: 10, h: 20, rgb: P }], level = { horizon: () => 250, rowsPerDegree: 14 };
  const f = spot(beach([...BUOYS, ...junk]), level); assert.deepEqual(f.map(x => Math.round(x.x / 10)), [30, 48, 61]); for (const seed of [4, 5, 6]) assert.equal(spot(beach([], { seed })).length, 0);
});
test("a short film settles what is really there, even hand-held", () => {
  const film = [0, 1, 2, 3, 4, 5].map(i => spot(beach([...BUOYS, ...(i === 5 ? [{ x: 760, y: 320, w: 6, h: 12, rgb: P }] : [])], { seed: i + 1, dx: i * 4 - 9, dy: i % 3 })));
  assert.equal(film.at(-1).length, 4); assert.equal(steady(film).length, 3);
});
test("a tap finds the outline of a faint buoy, and nothing on open water", () => {
  const faint = { x: 420, y: 280, w: 6, h: 13, rgb: [104, 104, 94] }, img = beach([faint]);
  assert.ok(near(snap(img, 424, 271, 20), faint)); assert.equal(snap(img, 700, 300, 20), null);
});
test("one picture gives a first guess at the turning buoy", () => {
  assert.deepEqual(guess(spot(beach(BUOYS))), ["slalom", "slalom", "turn"]); assert.deepEqual(guess([{ h: 10 }, { h: 10.5 }]), [null, null]); assert.deepEqual(guess([{ h: 9 }]), [null]);
});

test("pixels become directions however the phone is held", () => {
  const f = 1500, up = aim({ alpha: 0, beta: 90, gamma: 0 }, 0, f); assert.ok(Math.abs(wrap(up.heading)) < 0.01); assert.ok(Math.abs(up.look(f, 0).az - 45) < 0.01); assert.ok(up.look(0, 100).up < 0); assert.ok(Math.abs(up.horizon(0)) < 0.01);
  assert.ok(Math.abs(wrap(aim({ alpha: 270, beta: 90, gamma: 0 }, 0, f).heading - 90)) < 0.01);         // alpha runs anticlockwise
  const down = aim({ alpha: 0, beta: 80, gamma: 0 }, 0, f); assert.ok(Math.abs(down.up + 10) < 0.01); assert.ok(Math.abs(down.horizon(0) + f * Math.tan(10 * rad)) < 1);
  const side = aim({ alpha: 0, beta: 0, gamma: -90 }, 90, f); assert.ok(Math.abs(side.up) < 0.01); assert.ok(Math.abs(side.look(f, 0).az - 45) < 0.01, "right is right in landscape"); assert.ok(side.look(0, 100).up < 0, "down is down in landscape");
});

/** Pictures of a beach sprint course from several spots, with the errors a phone really has. */
function shoot({ seed, lanes = 1, gap = 30, spots, turnRGB = O, compass = 6, miss = 0, pier = false, sizes = true }) {
  const r = dice(seed), truth = []; for (let l = 0; l < lanes; l++) [85, 170, 250].forEach((d, i) => truth.push({ x: l * gap + r.g(1.5), y: d + r.g(3), type: i === 2 ? "turn" : "slalom", lane: l, rgb: i === 2 ? turnRGB : O }));
  const wrong = r.g(compass), H = 1.2 + r.u() * 0.9, lens = r.g(0.04), land = [{ id: 1, x: -400, y: 300 }, { id: 2, x: 500, y: 200 }];
  const views = spots.map(x => {
    const mid = Math.atan2((lanes - 1) * gap / 2 - x, 150) / rad + r.g(5), v = { ...unproject(at, [x + r.g(2.5), r.g(2.5)]), acc: 5, heading: mid + wrong + r.g(3), sd: 7, from: "compass", sights: [], marks: [] };
    for (const b of truth) { if (r.u() < miss) continue; const d = Math.hypot(b.x - x, b.y); v.sights.push({ az: (Math.atan2(b.x - x, b.y) / rad - mid) * (1 + lens) + r.g(0.08), ...(sizes && { h: H / d / rad * (1 + r.g(0.08)) }), rgb: b.rgb.map(c => c + r.g(10)) }); }
    if (pier) v.marks = land.map(l => ({ id: l.id, az: (Math.atan2(l.x - x, l.y) / rad - mid) * (1 + lens) })); return v;
  });
  const got = locate(views, pier ? land.map(l => ({ id: l.id, ...unproject(at, [l.x, l.y]) })) : []), q = project(at), kinds = got.ok ? sortCourse(got.buoys, got.spots) : [];
  return { got, truth, rows: got.buoys.map((b, i) => { const p = q(b), t = truth.reduce((a, c) => Math.hypot(c.x - p[0], c.y - p[1]) < Math.hypot(a.x - p[0], a.y - p[1]) ? c : a); return { off: Math.hypot(t.x - p[0], t.y - p[1]), acc: b.acc, right: kinds[i].type === t.type, sure: kinds[i].sure, lane: kinds[i].lane === t.lane }; }) };
}
const many = (n, o) => Array.from({ length: n }, (_, i) => shoot({ seed: i * 77 + 5, ...o })), share = (a, f) => a.filter(f).length / a.length, half = a => [...a].sort((x, y) => x - y)[a.length >> 1];
test("places a lane from three spots, and is honest about how well", () => {
  const rows = many(40, { spots: [-75, 0, 75] }).flatMap(x => x.rows); assert.ok(rows.length >= 118); assert.ok(half(rows.map(r => r.off)) < 14, `typically ${half(rows.map(r => r.off))} m out`);
  assert.ok(share(rows, r => r.off <= r.acc) > 0.63); assert.ok(share(rows, r => r.off <= 2 * r.acc) > 0.94); assert.ok(share(rows, r => r.right) > 0.93); assert.ok(share(rows.filter(r => r.sure), r => r.right) > 0.97);
});
test("two lanes of matching buoys don't get muddled", () => {
  for (const o of [{}, { turnRGB: Y }, { miss: 0.1 }]) { const all = many(12, { lanes: 2, spots: [-60, 15, 90], ...o }), rows = all.flatMap(x => x.rows); assert.ok(rows.length >= 66, `${rows.length} of 72`); assert.ok(share(rows, r => r.right) > 0.95); assert.ok(share(rows, r => r.lane) > 0.92); assert.ok(share(rows, r => r.off <= 2 * r.acc) > 0.94); }
});
test("landmarks beat a bad compass", () => {
  const o = { spots: [-75, 0, 75], compass: 14 }, bad = many(16, o).flatMap(x => x.rows.map(r => r.off)), good = many(16, { ...o, pier: true }).flatMap(x => x.rows.map(r => r.off)); assert.ok(half(good) < 0.75 * half(bad), `${half(good)} against ${half(bad)}`); assert.ok(half(good) < 8, `${half(good)}`);
});
test("tapped buoys with no outline still work, and standing still doesn't", () => {
  const rows = many(12, { spots: [-90, 0, 90], sizes: false }).flatMap(x => x.rows); assert.ok(rows.length >= 30); assert.ok(share(rows, r => r.off <= 2 * r.acc) > 0.85, `${share(rows, r => r.off <= 2 * r.acc)}`);
  assert.equal(shoot({ seed: 1, spots: [0, 1, 2] }).got.ok, false); assert.equal(locate([]).ok, false);
});
test("a fat barrel among slim tubes is the turning buoy", () => {
  const S = 0.2, F = 0.55; assert.deepEqual(guess([{ h: 30, fat: S }, { h: 16, fat: F }, { h: 15, fat: S }]), ["slalom", "turn", "slalom"]); assert.deepEqual(guess([{ h: 40, fat: F }, { h: 20, fat: F }]), ["slalom", "turn"]);
  const lane = (...f) => sortCourse(f.map(([y, fat], i) => ({ p: [i * 0.5, y], acc: 5, fat })), [[-60, 0], [0, 0], [60, 0]]);
  assert.deepEqual(lane([85, S], [170, S], [250, F]).map(k => [k.type, k.sure]), [["slalom", true], ["slalom", true], ["turn", true]]);
  assert.deepEqual(lane([85, S], [170, S], [195, F]).map(k => k.type), ["slalom", "slalom", "turn"]);
  const odd = lane([85, S], [170, F], [250, S]); assert.deepEqual(odd.map(k => k.type), ["slalom", "turn", "slalom"]); assert.ok(odd.every(k => !k.sure));
  assert.deepEqual(lane([85, F], [170, F], [250, F]).map(k => k.type), ["slalom", "slalom", "turn"]);
});
test("a lone buoy is the turn, but not for certain", () => { const [k] = sortCourse([{ p: [0, 200], acc: 5 }], [[-50, 0], [50, 0]]); assert.equal(k.type, "turn"); assert.equal(k.sure, false); });

test("a photo's own place, direction and lens are read", () => {
  const b = new DataView(new ArrayBuffer(400)); let o = 0; const u16 = v => { b.setUint16(o, v); o += 2; }, u32 = v => { b.setUint32(o, v); o += 4; };
  u16(0xffd8); u16(0xffe1); u16(380); u32(0x45786966); u16(0); const z = o; u16(0x4d4d); u16(42); u32(8);
  const tag = (t, k, n, v) => { u16(t); u16(k); u32(n); if (k === 3) { u16(v); u16(0); } else if (k === 2) { b.setUint8(o, v.charCodeAt(0)); o += 4; } else u32(v); };
  u16(2); tag(0x8769, 4, 1, 40); tag(0x8825, 4, 1, 60); u32(0); o = z + 40; u16(1); tag(0xa405, 3, 1, 77); u32(0);
  o = z + 60; u16(5); tag(1, 2, 2, "N"); tag(2, 5, 3, 140); tag(3, 2, 2, "W"); tag(4, 5, 3, 164); tag(17, 5, 1, 188); u32(0);
  o = z + 140; for (const [n, d] of [[50, 1], [42, 1], [0, 1], [1, 1], [54, 1], [0, 1], [2355, 10]]) { u32(n); u32(d); }
  const e = readExif(b.buffer); assert.equal(e.f35, 77); assert.ok(Math.abs(e.lat - 50.7) < 1e-9 && Math.abs(e.lon + 1.9) < 1e-9); assert.equal(e.heading, 235.5); assert.deepEqual(readExif(new ArrayBuffer(10)), {});
});
