// A small map you can pan, pinch and tap. Tiles come from OpenStreetMap when there's signal; without it, the course still draws on plain paper.
const TILE = 256, MAXZ = 19, rad = Math.PI / 180;
const world = p => { const s = Math.sin(p.lat * rad); return [(p.lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; };
const back = ([x, y]) => ({ lon: x * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / rad });

export class Chart {
  /** onTap({lat, lon}, index of the mark tapped, or -1). fixed: no panning, for use during a row. */
  constructor(el, { onTap, fixed = false } = {}) {
    this.el = el; this.z = 16; this.c = world({ lat: 50.7, lon: -1.9 }); this.marks = []; this.me = null; this.tiles = new Map(); this.quiet = 0;
    el.classList.add("map"); el.innerHTML = `<div class="tiles"></div><svg class="over" aria-hidden="true"></svg><a class="credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>`;
    this.box = el.firstElementChild; this.svg = el.children[1]; this.ro = new ResizeObserver(() => { if (this.fitTo) this.fit(this.fitTo); else this.draw(); }); this.ro.observe(el);
    if (!fixed) this.gestures(onTap);
  }
  get scale() { return TILE * 2 ** this.z; }
  px(p) { const w = world(p); return [(w[0] - this.c[0]) * this.scale + this.el.clientWidth / 2, (w[1] - this.c[1]) * this.scale + this.el.clientHeight / 2]; }
  at(x, y) { return back([(x - this.el.clientWidth / 2) / this.scale + this.c[0], (y - this.el.clientHeight / 2) / this.scale + this.c[1]]); }
  zoom(dz, x = this.el.clientWidth / 2, y = this.el.clientHeight / 2) {
    const p = world(this.at(x, y)); this.z = Math.min(21, Math.max(3, this.z + dz)); this.fitTo = null;
    this.c = [p[0] - (x - this.el.clientWidth / 2) / this.scale, p[1] - (y - this.el.clientHeight / 2) / this.scale]; this.draw();
  }
  look(p, z = this.z) { this.fitTo = null; this.c = world(p); this.z = z; this.draw(); }
  fit(points, pad = 44) {
    if (!points.length) return; this.fitTo = points; const w = points.map(world), xs = w.map(p => p[0]), ys = w.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    this.c = [(x0 + x1) / 2, (y0 + y1) / 2]; const s = Math.min((this.el.clientWidth - 2 * pad) / (x1 - x0 || 1e-9), (this.el.clientHeight - 2 * pad) / (y1 - y0 || 1e-9)); this.z = Math.min(19, Math.max(3, Math.log2(Math.max(s, 1) / TILE))); this.draw();
  }
  gestures(onTap) {
    const el = this.el, on = new Map(); let moved = 0, multi = false, tap = null;
    const spot = e => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    el.addEventListener("pointerdown", e => { if (e.target.closest("a,button")) return; el.setPointerCapture(e.pointerId); if (!on.size) { moved = 0; multi = false; } on.set(e.pointerId, spot(e)); if (on.size > 1) multi = true; });
    el.addEventListener("pointermove", e => {
      const was = on.get(e.pointerId); if (!was) return; const now = spot(e), others = [...on].filter(([k]) => k !== e.pointerId).map(([, p]) => p);
      moved += Math.hypot(now[0] - was[0], now[1] - was[1]); if (moved < 8 && !multi) return; on.set(e.pointerId, now);
      if (others.length) { const o = others[0], a = Math.hypot(was[0] - o[0], was[1] - o[1]), b = Math.hypot(now[0] - o[0], now[1] - o[1]); this.zoom(Math.log2(Math.max(b, 1) / Math.max(a, 1)), (now[0] + o[0]) / 2, (now[1] + o[1]) / 2); }
      else { this.fitTo = null; this.c = [this.c[0] - (now[0] - was[0]) / this.scale, this.c[1] - (now[1] - was[1]) / this.scale]; this.draw(); }
    });
    const up = e => {
      const p = on.get(e.pointerId); if (!p) return; on.delete(e.pointerId); if (e.type !== "pointerup" || moved >= 8 || multi) return;
      const d = this.marks.map(m => { const q = this.px(m); return Math.hypot(q[0] - p[0], q[1] - p[1]); }), i = d.length ? d.indexOf(Math.min(...d)) : -1; tap = [this.at(...p), i >= 0 && d[i] < 26 ? i : -1];
    };
    el.addEventListener("click", () => { const t = tap; tap = null; if (t) onTap?.(...t); });                  // waits for the click, or it would land on whatever the tap opened
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up); el.addEventListener("wheel", e => { e.preventDefault(); this.zoom(-e.deltaY / 300, ...spot(e)); }, { passive: false });
  }
  /** marks: [{lat, lon, finish, label, done, next, type, est, acc, loose}]. est with acc draws how far out it may be; loose ones are left off the line · me: {lat, lon, heading, acc} · trail: [{lat, lon}] */
  set(marks, me, trail = []) { this.marks = marks; this.me = me; this.trail = trail; this.draw(); }
  draw() {
    const W = this.el.clientWidth, H = this.el.clientHeight; if (!W || !H) return;
    const z = Math.min(MAXZ, Math.round(this.z)), n = 2 ** z, size = this.scale / n, x0 = this.c[0] * n - W / 2 / size, y0 = this.c[1] * n - H / 2 / size, keep = new Set();
    for (let y = Math.floor(y0); y <= y0 + H / size; y++) for (let x = Math.floor(x0); x <= x0 + W / size; x++) {
      if (y < 0 || y >= n) continue; const k = `${z}/${(x % n + n) % n}/${y}`; keep.add(k); let t = this.tiles.get(k);
      if (!t && Date.now() < this.quiet) continue;                                          // no signal: leave the map server alone for a while
      if (!t) { t = new Image(); t.alt = ""; t.draggable = false; t.onload = () => t.classList.add("in"); t.onerror = () => { this.quiet = Date.now() + 30000; this.tiles.delete(k); t.remove(); }; t.crossOrigin = "anonymous"; t.src = `https://tile.openstreetmap.org/${k}.png`; this.tiles.set(k, t); this.box.append(t); }
      t.style.cssText = `width:${(size + 0.5).toFixed(1)}px;height:${(size + 0.5).toFixed(1)}px;transform:translate(${((x - x0) * size).toFixed(1)}px,${((y - y0) * size).toFixed(1)}px)`;
    }
    for (const [k, t] of this.tiles) if (!keep.has(k)) { t.remove(); this.tiles.delete(k); }
    const P = p => this.px(p).map(v => v.toFixed(1)), path = a => a.map((p, i) => `${i ? "L" : "M"}${P(p)}`).join(""), order = this.marks.filter(m => !m.loose).sort((a, b) => (a.finish ? 1 : 0) - (b.finish ? 1 : 0)), fin = this.marks.find(m => m.finish);
    let o = order.length > 1 || fin ? `<path d="${path([...(fin ? [fin] : []), ...order])}" class="leg"/>` : ""; if (this.trail?.length > 1) o += `<path d="${path(this.trail)}" class="trail"/>`;
    for (const m of this.marks) { const [x, y] = P(m), near = m.est && m.acc ? m.acc / (156543.034 * Math.cos(m.lat * rad) / 2 ** this.z) : 0; if (near > 17) o += `<circle cx="${x}" cy="${y}" r="${Math.min(600, near).toFixed(1)}" class="doubt"/>`; o += `<g transform="translate(${x} ${y})" class="mark${m.finish ? " fin" : ""}${m.done ? " done" : ""}${m.next ? " next" : ""}">${m.finish ? '<rect x="-17" y="-17" width="34" height="34" rx="9"/><path d="M-6 9V-9H7L4-4.500 7 0H-6"/>' : `${m.type === "turn" ? '<circle r="23" class="ring"/>' : ""}<circle r="17"/><text y="6.500">${m.label ?? ""}</text>`}</g>`; }
    if (this.me) { const [x, y] = P(this.me), m = 156543.034 * Math.cos(this.me.lat * rad) / 2 ** this.z, h = this.me.heading; o += `<g transform="translate(${x} ${y})" class="me">${this.me.acc ? `<circle class="acc" r="${Math.min(400, this.me.acc / m).toFixed(1)}"/>` : ""}${h == null ? '<circle r="9"/>' : `<path transform="rotate(${h.toFixed(0)})" d="M0-19 11 13 0 7-11 13Z"/>`}</g>`; }
    this.svg.setAttribute("viewBox", `0 0 ${W} ${H}`); this.svg.innerHTML = o;
  }
  stop() { this.ro.disconnect(); }
}
