// The camera's view of the rower → the technique numbers Hal's rules use. No DOM, so tests can drive it.
// Input is MediaPipe's 33 body points in metres (x right, y down, z away from the camera).
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), unit = a => { const l = len(a) || 1; return a.map(x => x / l); };
const mid = (a, b) => a.map((x, i) => (x + b[i]) / 2), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], deg = 180 / Math.PI;
const angle = (a, b, c) => Math.acos(Math.min(1, Math.max(-1, dot(unit(sub(a, b)), unit(sub(c, b)))))) * deg;
const NEED = [[11, 13, 15, 23, 25, 27], [12, 14, 16, 24, 26, 28]];                  // left and right: shoulder, elbow, wrist, hip, knee, ankle

/** One frame. Facing the rower the feet are usually hidden, so it then gives leaning alone, marked `part`. points: [{x, y, z, visibility}] ×33. up: which way is up in the camera's view. Returns null when too little shows. */
export function readPose(points, up = [0, -1, 0]) {
  if (!points || points.length < 29) return null; const P = i => [points[i].x, points[i].y, points[i].z], seen = i => (points[i].visibility ?? 1) > 0.5;
  if (![11, 12, 23, 24].every(seen)) return null; up = unit(up); const sides = NEED.filter(s => s.every(seen)), a = sub(P(11), P(12)), face = Math.abs(a[0]) / (len(a) || 1);      // face: 1 facing the camera, 0 side-on
  if (!sides.length) { if (face < 0.6) return null; const t = sub(mid(P(11), P(12)), mid(P(23), P(24))); return { part: true, face, lean: Math.atan2(t[0] * -up[1] + t[1] * up[0], t[0] * up[0] + t[1] * up[1]) * deg }; }
  const avg = f => sides.reduce((n, s) => n + f(s.map(P)), 0) / sides.length, hip = mid(P(23), P(24)), sh = mid(P(11), P(12)), torso = sub(sh, hip);
  const ank = sides.map(s => P(s[5])).reduce((a, b, _, l) => a.map((x, i) => x + b[i] / l.length), [0, 0, 0]);
  let fwd = sub(ank, hip); fwd = sub(fwd, up.map(x => x * dot(fwd, up))); if (len(fwd) < 0.08) return null; fwd = unit(fwd); const across = cross(up, fwd), h = dot(torso, up);
  return { face, knee: avg(([, , , H, K, A]) => angle(H, K, A)), elbow: avg(([S, E, W]) => angle(S, E, W)), torso: Math.atan2(dot(torso, fwd), h) * deg, lean: Math.atan2(dot(torso, across), h) * deg };
}

const med3 = a => a.map((x, i) => i && i < a.length - 1 ? [a[i - 1], x, a[i + 1]].sort((p, q) => p - q)[1] : x);
/** When a value has gone a fraction `k` of the way from `a` to `b`, as a fraction of the drive. */
function crossing(v, u, a, b, k) { const goal = a + (b - a) * k, s = Math.sign(b - a); for (let i = 0; i < v.length; i++) if ((v[i] - goal) * s >= 0) { if (!i) return u[0]; const f = (goal - v[i - 1]) / (v[i] - v[i - 1] || 1); return u[i - 1] + (u[i] - u[i - 1]) * f; } return 1; }

/** One stroke. frames: [{t, ...readPose} | {t, none: true}]. e: {start, drive} from the stroke detector. */
export function readStroke(frames, e) {
  const all = frames.filter(f => f.t >= e.start - 0.05 && f.t <= e.start + e.drive + 0.1), f = all.filter(x => !x.none && !x.part), half = all.filter(x => x.part);
  if (half.length >= 5 && half.length / all.length > 0.6) return { legs: null, body: null, arms: null, lean: +Math.abs(half.map(x => x.lean).sort((a, b) => a - b)[half.length >> 1]).toFixed(3), torso: null, knee: null };
  if (f.length < 5 || f.length / all.length < 0.6) return null; const u = f.map(x => Math.min(1, Math.max(0, (x.t - e.start) / e.drive))), S = k => med3(f.map(x => x[k])), knee = S("knee"), elbow = S("elbow"), torso = S("torso");
  const k0 = Math.min(...knee.slice(0, Math.ceil(knee.length / 2))), k1 = Math.max(...knee), e1 = Math.max(...elbow.slice(0, Math.ceil(elbow.length * 0.7))), e0 = elbow.at(-1), t0 = Math.max(...torso.slice(0, Math.ceil(torso.length / 2))), t1 = Math.min(...torso.slice(-3));
  if (k1 - k0 < 25) return null;                                                          // the legs hardly moved: a drill, or a bad view
  const m = k => f.map(x => x[k]).sort((a, b) => a - b)[f.length >> 1], r = x => +x.toFixed(3), face = m("face");
  // The camera judges depth poorly, so angles are only given when they can be seen: lean from the front or back, layback and knees from the side.
  return { legs: r(crossing(knee, u, k0, k1, 0.92)), body: t0 - t1 > 12 ? r(crossing(torso, u, t0, t1, 0.2)) : null, arms: e1 - e0 > 20 ? r(crossing(elbow, u, e1, e0, 0.2)) : null, lean: face > 0.6 ? r(Math.abs(m("lean"))) : null, torso: face < 0.85 ? r(t1) : null, knee: face < 0.85 ? r(k0) : null };
}

/** Up, in the camera's view, from the phone's gravity reading. turn: how far the screen is rotated, in degrees. */
export function upInView([x, y, z], front, turn = 0) {
  const a = turn / deg, right = x * Math.cos(a) - y * Math.sin(a), top = x * Math.sin(a) + y * Math.cos(a), v = front ? [-right, -top, z] : [right, -top, -z];
  return v[1] > 0 ? v.map(n => -n) : v;                                                   // iPhones and Androids give opposite signs
}
