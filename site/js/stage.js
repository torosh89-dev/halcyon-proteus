// The slides. One device stands in the middle; changing slide turns it away behind a seam that sweeps across, and the next turns in after it.
// The shapes come straight from the CAD files (tools/site-models.py).
import * as T from "../vendor/three.module.min.js";
import { calm } from "./access.js";

const TALL = 100, TURN = 1.25, TIME = .78, REST = -.3;               // height of a device on the stage, how far it turns in a change, how long that takes, and how it stands
const b64 = (s, A) => new A(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer);
const FINISH = {                                  // how each kind of surface takes the light
  paint: { roughness: .42, clearcoat: 1, clearcoatRoughness: .07 },
  rubber: { roughness: .5, clearcoat: .5, clearcoatRoughness: .3 },
  metal: { roughness: .28, metalness: 1 },
  brass: { roughness: .3, metalness: 1 },
  glass: { roughness: .08, clearcoat: 1, clearcoatRoughness: .02 },
};

/** Face normals, smoothed only across edges shallower than about 35 degrees, so moulded curves shine and machined edges stay sharp. */
function crease(pos, idx) {
  const n = idx.length, out = new Float32Array(n * 3), nor = new Float32Array(n * 3), fn = new Float32Array(n), at = new Map();
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    fn[i] = uy * vz - uz * vy; fn[i + 1] = uz * vx - ux * vz; fn[i + 2] = ux * vy - uy * vx;
    for (const k of [0, 1, 2]) { const v = idx[i + k]; out.set([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], (i + k) * 3); let l = at.get(v); if (!l) at.set(v, l = []); l.push(i); }
  }
  for (let i = 0; i < n; i++) {
    const f = i - i % 3, L = Math.hypot(fn[f], fn[f + 1], fn[f + 2]) || 1; let x = 0, y = 0, z = 0;
    for (const g of at.get(idx[i])) { const M = Math.hypot(fn[g], fn[g + 1], fn[g + 2]) || 1; if ((fn[f] * fn[g] + fn[f + 1] * fn[g + 1] + fn[f + 2] * fn[g + 2]) / (L * M) > .82) { x += fn[g]; y += fn[g + 1]; z += fn[g + 2]; } }
    const l = Math.hypot(x, y, z) || 1; nor.set([x / l, y / l, z / l], i * 3);
  }
  return [out, nor];
}

const ROLES = ["b", "a", "k", "s"];               // casing, accents, keys, rubber skin: the parts that change with the colour
/** One device: its parts merged into a mesh per finish. `apart` slides every part along the front-to-back line, `dyed` turns the CAD's own colours into `dyes`. */
function build(data) {
  const group = new T.Group(), apart = { value: 0 }, axis = { value: new T.Vector3(...data.axis) }, kinds = {}, dyed = { value: 0 }, dyes = { value: ROLES.map(() => new T.Color()) };
  const slide = s => { s.uniforms.apart = apart; s.uniforms.axis = axis; s.uniforms.dyed = dyed; s.uniforms.dyes = dyes; s.vertexShader = "attribute float along;uniform float apart;uniform vec3 axis;\n" + s.vertexShader.replace("#include <color_vertex>", "#include <color_vertex>\n#ifdef USE_COLOR\nif(role>-.5)vColor.rgb=mix(vColor.rgb,dyes[int(role+.5)],dyed);\n#endif").replace("void main() {", "attribute float role;uniform float dyed;uniform vec3 dyes[4];\nvoid main() {").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed+=axis*along*apart;"); };
  const zs = data.parts.map(p => p.z), mid = data.axis[1] === 1 ? Math.min(...zs) : (Math.min(...zs) + Math.max(...zs)) / 2;
  for (const p of data.parts) {
    const raw = b64(p.p, Int16Array), pos = Float32Array.from(raw, v => v / 100), [v, n] = crease(pos, b64(p.i, Uint16Array));
    (kinds[p.k] ??= []).push({ v, n, c: new T.Color("#" + p.c), r: ROLES.indexOf(p.r), z: (p.z - mid) * 2.1 });
  }
  for (const [k, list] of Object.entries(kinds)) {
    const N = list.reduce((a, l) => a + l.v.length, 0), v = new Float32Array(N), n = new Float32Array(N), c = new Float32Array(N), z = new Float32Array(N / 3), r = new Float32Array(N / 3); let o = 0;
    for (const l of list) { v.set(l.v, o); n.set(l.n, o); for (let i = 0; i < l.v.length; i += 3) { l.c.toArray(c, o + i); z[(o + i) / 3] = l.z; r[(o + i) / 3] = l.r; } o += l.v.length; }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(v, 3)); g.setAttribute("normal", new T.BufferAttribute(n, 3)); g.setAttribute("color", new T.BufferAttribute(c, 3)); g.setAttribute("along", new T.BufferAttribute(z, 1)); g.setAttribute("role", new T.BufferAttribute(r, 1));
    const m = new T.MeshPhysicalMaterial({ vertexColors: true, ...FINISH[k] }); m.onBeforeCompile = slide; m.clipShadows = true;
    const mesh = new T.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); mesh.customDepthMaterial.onBeforeCompile = slide;
    group.add(mesh);
  }
  return { group, apart, dyed, dyes, size: data.size, lift: data.axis[1] === 1 ? 0 : data.axis[1] * 75 };
}

/** A photographer's room for the varnish to reflect: long soft lamps on warm walls. */
export function room(renderer) {
  const s = new T.Scene(), box = new T.BoxGeometry();
  const wall = new T.Mesh(box, new T.MeshBasicMaterial({ color: "#8d7f70", side: T.BackSide })); wall.scale.set(20, 12, 20); s.add(wall);
  const lamp = (x, y, z, a, b, c, k) => { const m = new T.Mesh(box, new T.MeshBasicMaterial()); m.material.color.setRGB(k, k * .96, k * .9); m.position.set(x, y, z); m.scale.set(a, b, c); s.add(m); };
  lamp(0, 5.8, 1, 9, .1, 2.2, 9); lamp(0, 5.8, -4, 9, .1, 1.2, 6); lamp(-9.6, 1.5, 2, .1, 6, 2.6, 7); lamp(9.6, 2.5, 3, .1, 5, 1.2, 8); lamp(3, 2, 9.6, 1.2, 5, .1, 3.5);
  const floor = new T.Mesh(box, new T.MeshBasicMaterial({ color: "#3a1d10" })); floor.position.y = -5.8; floor.scale.set(20, .1, 20); s.add(floor);
  const gen = new T.PMREMGenerator(renderer), t = gen.fromScene(s, .03).texture; gen.dispose(); return t;
}

export async function stage(canvas, names, { base = "models/", start = 0, colours = [], onchange, onload } = {}) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = T.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; renderer.localClippingEnabled = true;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 20, 3000); scene.environment = room(renderer); scene.environmentIntensity = 1.05;
  const sun = new T.DirectionalLight("#fff3e2", 2.1); sun.position.set(-190, 330, 210); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .9;
  Object.assign(sun.shadow.camera, { left: -170, right: 170, top: 170, bottom: -170, near: 50, far: 800 }); scene.add(sun);
  const floor = new T.Mesh(new T.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new T.ShadowMaterial({ color: "#1a100c", opacity: .26 })); floor.receiveShadow = true; scene.add(floor);

  // Each slide has its own cutting plane: the seam. It always passes through the camera, so it looks like a straight upright line.
  const n = names.length, slots = names.map((_, i) => { const g = new T.Group(); g.visible = false; scene.add(g); return { g, yaw: 0, tilt: 0, toYaw: 0, toTilt: 0, open: 0, want: 0, item: null, dye: colours[i] || {}, fresh: true, seam: new T.Plane(new T.Vector3(1, 0, 0), 1e5), size: 1, base: 0 }; });
  let at = start, from = -1, way = 1, p = 1, W = 0, H = 0, wideBox = 1, seen = true, last = 0, raf = 0, still = false, drag = null;

  const fit = () => {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height;
    const css = getComputedStyle(canvas), top = parseFloat(css.getPropertyValue("--top")) * H, low = parseFloat(css.getPropertyValue("--low")) * H, px = Math.max(120, low - top);
    wideBox = Math.min(1.16, W * .82 / px);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W, H, false); cam.aspect = W / H;
    const d = TALL * H / px / 2 / Math.tan(cam.fov / 2 * Math.PI / 180); cam.position.set(0, TALL / 2 + d * .13, d); cam.lookAt(0, TALL / 2, 0);
    cam.setViewOffset(W, H, 0, H / 2 - (top + low) / 2, W, H); cam.updateProjectionMatrix(); slots.forEach(measure); wake();
  };
  const tone = new T.Color();
  const measure = s => { if (s.item) { const [x, y, z] = s.item.size; s.size = TALL * Math.min(1 / y, wideBox / (x + z * .45)); s.base = (TALL - s.size * y) * .4; } };
  const cut = (s, x, side) => { const dx = x - cam.position.x, dz = -cam.position.z, l = Math.hypot(dx, dz); s.seam.normal.set(-dz / l * side, 0, dx / l * side); s.seam.constant = -(s.seam.normal.x * x); };
  const frame = t => {
    raf = 0; const dt = Math.min(.05, (t - last) / 1000 || .016); last = t; const quick = calm.matches || still, k = quick ? 1 : 1 - Math.exp(-dt * 6);
    if (p < 1) { p = quick ? 1 : Math.min(1, p + dt / TIME); if (p === 1) from = -1; }
    const e = p < .5 ? 4 * p ** 3 : 1 - (2 - 2 * p) ** 3 / 2, reach = TALL * wideBox * .62, base = slots[at].base * (from < 0 ? 1 : e) + (from < 0 ? 0 : slots[from].base * (1 - e)); floor.position.y = base;
    let wet = false;
    slots.forEach((s, i) => {
      if (s.item) {                               // the colour flows from the last one to the new one
        const { dyed, dyes } = s.item, to = s.dye.b ? 1 : 0, q = quick || s.fresh || !s.g.visible ? 1 : 1 - Math.exp(-dt * 9), jump = dyed.value < .01;
        if (to) ROLES.forEach((r, j) => dyes.value[j].lerp(tone.set(s.dye[r]), jump ? 1 : q)); dyed.value += (to - dyed.value) * q; s.fresh = false;
        if (Math.abs(to - dyed.value) > .002 || (to && ROLES.some((r, j) => { tone.set(s.dye[r]); const c = dyes.value[j]; return Math.abs(c.r - tone.r) + Math.abs(c.g - tone.g) + Math.abs(c.b - tone.b) > .002; }))) wet = true;
      }
      const on = i === at, out = i === from; s.g.visible = !!s.item && (on || out); if (!s.g.visible) { s.yaw = s.tilt = s.open = s.want = s.toYaw = s.toTilt = 0; return; }
      if (s.toYaw || s.toTilt) { const done = Math.abs(s.toYaw) + Math.abs(s.toTilt) < .002, q = done ? 1 : k, a = s.toYaw * q, b = s.toTilt * q; s.yaw += a; s.toYaw -= a; s.tilt += b; s.toTilt -= b; }   // the buttons turn it the rest of the way, a little each frame
      if (from < 0) cut(s, -1e4, 1); else cut(s, way * (reach - 2 * reach * e), on ? way : -way);
      s.open += (s.want - s.open) * k; const sway = quick ? 0 : Math.sin(t / 2600) * .07;
      s.g.rotation.y = REST + s.yaw + sway + (out ? -way * TURN * e : on ? way * TURN * (1 - e) : 0);
      s.g.position.y = base; s.g.scale.setScalar(s.size * (1 - .3 * s.open)); s.item.group.rotation.x = s.tilt; s.item.apart.value = s.open; s.item.group.position.y = Math.abs(s.tilt) * 34 + s.open * (s.item.lift + 12);
    });
    renderer.render(scene, cam);
    if (seen && !still && (p < 1 || drag || wet || !calm.matches || slots.some(s => s.toYaw || s.toTilt || Math.abs(s.want - s.open) > .001))) wake();
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };

  /** Change to slide i. `dir` is 1 for forwards, when the seam sweeps from right to left. */
  const go = (i, dir) => { i = (i % n + n) % n; if (i === at) return; const f = (i - at + n) % n; way = dir || (f <= n / 2 ? 1 : -1); from = at; at = i; p = 0; slots[from].want = 0; last = performance.now(); onchange?.(i, way); wake(); };

  // Drag the device to turn it round. Swipe the space beside it to change slide.
  const ray = new T.Raycaster(), hit = new T.Box3(), spot = new T.Vector2();
  canvas.addEventListener("pointerdown", e => {
    if (e.button) return; const r = canvas.getBoundingClientRect(); ray.setFromCamera(spot.set((e.clientX - r.left) / W * 2 - 1, 1 - (e.clientY - r.top) / H * 2), cam);
    const it = slots[at].item, on = it && ray.ray.intersectsBox(hit.setFromObject(it.group));
    drag = { on, x: e.clientX, y: e.clientY, x0: e.clientX, touch: e.pointerType === "touch" }; canvas.setPointerCapture(e.pointerId); canvas.classList.add("held"); wake();
  });
  canvas.addEventListener("pointermove", e => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.on) { const s = slots[at]; s.yaw += dx * .0095; if (!drag.touch) s.tilt = Math.max(-.7, Math.min(.7, s.tilt + dy * .006)); }
  });
  const drop = e => { if (!drag) return; const d = drag, dx = d.x - d.x0; drag = null; canvas.classList.remove("held"); if (!d.on && e.type === "pointerup" && Math.abs(dx) > 40) go(at - Math.sign(dx), -Math.sign(dx)); wake(); };
  canvas.addEventListener("pointerup", drop); canvas.addEventListener("pointercancel", drop);

  new ResizeObserver(fit).observe(canvas); new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(canvas); document.addEventListener("calm", wake); fit();
  const load = async i => { const r = await fetch(`${base}${names[i]}.json`); if (!r.ok) throw new Error(names[i]); const it = build(await r.json()), s = slots[i]; it.group.children.forEach(m => { m.material.clippingPlanes = [s.seam]; }); s.item = it; measure(s); s.g.add(it.group); onload?.(i); wake(); };
  await load(start); const rest = Promise.allSettled(names.map((_, i) => i === start ? 0 : load(i)));
  return { go, next: d => go(at + d, d), rest, get at() { return at; }, get moving() { return p < 1; }, open: v => { slots[at].want = v; wake(); }, dye: (i, c, now) => { slots[i].dye = c; if (now) slots[i].fresh = true; wake(); }, spin: d => { slots[at].yaw += d; wake(); },
    /** What the buttons do, for anyone who can't drag: an eighth of a turn, and tip it forwards, back, then level. */
    turn() { slots[at].toYaw += Math.PI / 4; wake(); }, tilt() { const s = slots[at], now = s.tilt + s.toTilt; s.toTilt = (now > .25 ? -.5 : now < -.25 ? 0 : .5) - s.tilt; wake(); },
    /** Used by tools/site-shots.mjs to take the still pictures. */
    async still(i, yaw, open = 0) { await rest; still = true; at = i; from = -1; p = 1; floor.visible = false; const s = slots[i]; s.yaw = yaw; s.want = s.open = open; cam.clearViewOffset(); const m = s.size * Math.max(s.item.size[0], s.item.size[1] * 1.15, s.item.size[2] * .8) * 1.28, y = s.base + s.size * s.item.size[1] / 2; cam.position.set(0, y + 60, m / 2 / Math.tan(cam.fov / 2 * Math.PI / 180) + 60); cam.lookAt(0, y, 0); cam.updateProjectionMatrix(); s.g.visible = true; frame(performance.now()); return canvas.toDataURL("image/png"); } };
}
