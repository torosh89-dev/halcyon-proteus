// The varnished turntable. Four devices stand on it at their true relative sizes; the shapes come straight from the CAD files (tools/site-models.py).
import * as T from "../vendor/three.module.min.js";

const R = 190, SHIFT = .235;                                    // how far each device stands from the middle, in millimetres
const calm = matchMedia("(prefers-reduced-motion: reduce)");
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

/** One device: its parts merged into a mesh per finish. `apart` slides every part along the front-to-back line. */
function build(data) {
  const group = new T.Group(), apart = { value: 0 }, axis = { value: new T.Vector3(...data.axis) }, kinds = {};
  const slide = s => { s.uniforms.apart = apart; s.uniforms.axis = axis; s.vertexShader = "attribute float along;uniform float apart;uniform vec3 axis;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed+=axis*along*apart;"); };
  const zs = data.parts.map(p => p.z), mid = data.axis[1] === 1 ? Math.min(...zs) : (Math.min(...zs) + Math.max(...zs)) / 2;
  for (const p of data.parts) {
    const raw = b64(p.p, Int16Array), pos = Float32Array.from(raw, v => v / 100), [v, n] = crease(pos, b64(p.i, Uint16Array));
    (kinds[p.k] ??= []).push({ v, n, c: new T.Color("#" + p.c), z: (p.z - mid) * 2.1 });
  }
  for (const [k, list] of Object.entries(kinds)) {
    const N = list.reduce((a, l) => a + l.v.length, 0), v = new Float32Array(N), n = new Float32Array(N), c = new Float32Array(N), z = new Float32Array(N / 3); let o = 0;
    for (const l of list) { v.set(l.v, o); n.set(l.n, o); for (let i = 0; i < l.v.length; i += 3) { l.c.toArray(c, o + i); z[(o + i) / 3] = l.z; } o += l.v.length; }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(v, 3)); g.setAttribute("normal", new T.BufferAttribute(n, 3)); g.setAttribute("color", new T.BufferAttribute(c, 3)); g.setAttribute("along", new T.BufferAttribute(z, 1));
    const m = new T.MeshPhysicalMaterial({ vertexColors: true, ...FINISH[k] }); m.onBeforeCompile = slide;
    const mesh = new T.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.customDepthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); mesh.customDepthMaterial.onBeforeCompile = slide;
    group.add(mesh);
  }
  // The same device upside down under the varnish: its reflection, drawn only where the turntable is.
  const ghost = new T.Group();
  for (const mesh of group.children) { const m = mesh.material.clone(); m.onBeforeCompile = slide; Object.assign(m, { stencilWrite: true, stencilRef: 1, stencilFunc: T.EqualStencilFunc }); const g = new T.Mesh(mesh.geometry, m); g.renderOrder = -1; g.frustumCulled = false; ghost.add(g); }
  ghost.scale.y = -1;
  return { group, ghost, apart, size: data.size, lift: data.axis[1] === 1 ? 0 : data.axis[1] * 75 };
}

/** A photographer's room for the varnish to reflect: long soft lamps on warm walls. */
function room(renderer) {
  const s = new T.Scene(), box = new T.BoxGeometry();
  const wall = new T.Mesh(box, new T.MeshBasicMaterial({ color: "#8d7f70", side: T.BackSide })); wall.scale.set(20, 12, 20); s.add(wall);
  const lamp = (x, y, z, a, b, c, k) => { const m = new T.Mesh(box, new T.MeshBasicMaterial()); m.material.color.setRGB(k, k * .96, k * .9); m.position.set(x, y, z); m.scale.set(a, b, c); s.add(m); };
  lamp(0, 5.8, 1, 9, .1, 2.2, 9); lamp(0, 5.8, -4, 9, .1, 1.2, 6); lamp(-9.6, 1.5, 2, .1, 6, 2.6, 7); lamp(9.6, 2.5, 3, .1, 5, 1.2, 8); lamp(3, 2, 9.6, 1.2, 5, .1, 3.5);
  const floor = new T.Mesh(box, new T.MeshBasicMaterial({ color: "#3a1d10" })); floor.position.y = -5.8; floor.scale.set(20, .1, 20); s.add(floor);
  const gen = new T.PMREMGenerator(renderer), t = gen.fromScene(s, .03).texture; gen.dispose(); return t;
}

export async function stage(canvas, names, { base = "models/", start = 0, onchange, onload } = {}) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, stencil: true });
  renderer.toneMapping = T.NeutralToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 250, 2600); scene.environment = room(renderer); scene.environmentIntensity = 1.05;
  const sun = new T.DirectionalLight("#fff3e2", 2); sun.position.set(-180, 420, 330); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 7; sun.shadow.bias = -.0006; sun.shadow.normalBias = .4;
  Object.assign(sun.shadow.camera, { left: -340, right: 340, top: 340, bottom: -340, near: 50, far: 1100 }); scene.add(sun);

  const table = new T.Group(); scene.add(table);
  const cedar = await new T.TextureLoader().loadAsync("media/cedar.webp"); cedar.colorSpace = T.SRGBColorSpace; cedar.wrapS = cedar.wrapT = T.RepeatWrapping; cedar.anisotropy = 8;
  const RAD = R + 112, top = new T.CircleGeometry(RAD, 128); top.rotateX(-Math.PI / 2);
  const varnish = { roughness: .5, clearcoat: 1, clearcoatRoughness: .035 };
  const mark = new T.Mesh(top, new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false, stencilWrite: true, stencilRef: 1, stencilZPass: T.ReplaceStencilOp })); mark.renderOrder = -2; table.add(mark);
  const deck = new T.Mesh(top, new T.MeshPhysicalMaterial({ map: cedar, ...varnish, transparent: true, opacity: .86 })); deck.receiveShadow = true; table.add(deck);
  const profile = [[RAD, 0], [RAD + 3, -1], [RAD + 5, -4], [RAD + 5, -13], [RAD + 2, -17], [RAD - 14, -19]].map(p => new T.Vector2(...p));
  table.add(new T.Mesh(new T.LatheGeometry(profile, 160), new T.MeshPhysicalMaterial({ color: "#1a100c", ...varnish, side: T.DoubleSide })));
  const inlay = new T.Mesh(new T.RingGeometry(RAD - 9, RAD - 6.5, 160).rotateX(-Math.PI / 2), new T.MeshPhysicalMaterial({ color: "#ebe1d6", ...varnish })); inlay.position.y = .25; table.add(inlay);

  const n = names.length, slots = names.map((_, i) => { const g = new T.Group(), a = i / n * Math.PI * 2; g.position.set(Math.sin(a) * R, 0, Math.cos(a) * R); g.rotation.y = a; const spin = new T.Group(); g.add(spin); table.add(g); return { g, spin, yaw: 0, tilt: 0, open: 0, want: 0, item: null }; });
  let at = start, turn = -start / n * Math.PI * 2, goal = turn, W = 0, H = 0, seen = true, last = 0, raf = 0, wide = false, still = false;
  table.rotation.y = turn;

  const fit = () => {
    const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height; wide = W > 1080;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); renderer.setSize(W, H, false); cam.aspect = W / H;
    const span = wide ? 600 : 262, d = Math.max(span / 2 / Math.tan(cam.fov / 2 * Math.PI / 180) / Math.min(cam.aspect, wide ? 1.6 : 1.25), 560);
    cam.position.set(0, wide ? 205 : 190, R + d); cam.lookAt(0, wide ? 30 : 44, R * .55);
    if (wide) cam.setViewOffset(W, H, -W * SHIFT, 0, W, H); else cam.clearViewOffset(); cam.updateProjectionMatrix(); wake();
  };
  const frame = t => {
    raf = 0; const dt = Math.min(.05, (t - last) / 1000 || .016); last = t; const k = calm.matches || still ? 1 : 1 - Math.exp(-dt * 5.5);
    if (!drag || drag.mode !== "ring") turn += (goal - turn) * k; table.rotation.y = turn;
    slots.forEach((s, i) => {
      const on = i === at; if (!on && !drag) { s.want = 0; s.yaw += (0 - s.yaw) * k; s.tilt += (0 - s.tilt) * k; }
      s.open += (s.want - s.open) * k; const sway = calm.matches || still ? 0 : Math.sin(t / 2600 + i) * .1;
      s.spin.rotation.y = s.yaw - .42 + (on ? sway : 0); if (s.item) { s.item.group.rotation.x = s.tilt; s.item.apart.value = s.open; s.item.ghost.visible = s.open < .02 && Math.abs(s.tilt) < .02; s.item.group.position.y = Math.abs(s.tilt) * 34 + s.open * s.item.lift; }
    });
    renderer.render(scene, cam);
    const busy = Math.abs(goal - turn) > .0005 || slots.some(s => Math.abs(s.want - s.open) > .001) || drag;
    if (seen && !still && (busy || !calm.matches)) wake();
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(frame); };

  /** Bring device i to the front by the shorter way round. */
  const go = i => { i = (i % n + n) % n; let d = (-i / n * Math.PI * 2 - goal) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; goal += d; const was = at; at = i; if (was !== i) onchange?.(i); wake(); };

  // Drag the front device to turn it round. Drag anywhere else to turn the table.
  let drag = null; const ray = new T.Raycaster(), hit = new T.Box3();
  canvas.addEventListener("pointerdown", e => {
    if (e.button) return; const r = canvas.getBoundingClientRect(), o = wide ? SHIFT * 2 : 0; ray.setFromCamera(new T.Vector2((e.clientX - r.left) / W * 2 - 1 - o, 1 - (e.clientY - r.top) / H * 2), camPlain());
    const it = slots[at].item; const on = it && ray.ray.intersectsBox(hit.setFromObject(it.group));
    drag = { mode: on ? "device" : "ring", x: e.clientX, y: e.clientY, v: 0, t: e.timeStamp, x0: e.clientX, touch: e.pointerType === "touch" }; canvas.setPointerCapture(e.pointerId); canvas.classList.add("held"); wake();
  });
  const camPlain = () => { const c = cam.clone(); c.clearViewOffset(); c.updateProjectionMatrix(); c.updateMatrixWorld(); return c; };
  canvas.addEventListener("pointermove", e => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.v = dx / Math.max(1, e.timeStamp - drag.t); drag.t = e.timeStamp; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.mode === "ring") { turn += dx * .0042; goal = turn; } else { const s = slots[at]; s.yaw += dx * .0095; if (!drag.touch) s.tilt = Math.max(-.7, Math.min(.7, s.tilt + dy * .006)); }
  });
  const drop = () => { if (!drag) return; const d = drag; drag = null; canvas.classList.remove("held"); if (d.mode === "ring") { const step = Math.PI * 2 / n; let to = Math.round(-(turn + d.v * .16) / step); if (to === Math.round(-(turn - (d.x - d.x0) * .0042) / step) && Math.abs(d.x - d.x0) > 45) to += d.x < d.x0 ? 1 : -1; goal = -to * step; const i = (to % n + n) % n; if (i !== at) { at = i; onchange?.(i); } } wake(); };
  canvas.addEventListener("pointerup", drop); canvas.addEventListener("pointercancel", drop);

  new ResizeObserver(fit).observe(canvas); new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe(canvas); calm.addEventListener("change", wake); fit();
  const load = async i => { const r = await fetch(`${base}${names[i]}.json`); if (!r.ok) throw new Error(names[i]); const it = build(await r.json()), s = slots[i]; s.item = it; s.spin.add(it.group, it.ghost); onload?.(i); wake(); };
  await load(start); const rest = Promise.allSettled(names.map((_, i) => i === start ? 0 : load(i)));
  return { go, next: d => go(at + d), rest, get at() { return at; }, open: v => { slots[at].want = v; wake(); }, spin: d => { slots[at].yaw += d; wake(); },
    /** Used by tools/shots.mjs to take the still pictures. */
    async still(i, yaw, open = 0) { await rest; still = true; at = i; goal = turn = -i / n * Math.PI * 2; slots.forEach((s, j) => { s.g.visible = j === i; s.want = s.open = j === i ? open : 0; s.yaw = yaw; }); table.children.forEach(c => { if (c.isMesh) c.visible = false; }); slots[i].item.ghost.scale.y = 0; cam.clearViewOffset(); const z = slots[i].item.size; const m = Math.max(z[0], z[1] * 1.15, z[2] * .8) * 1.28; cam.position.set(0, z[1] / 2 + 75, R + m / 2 / Math.tan(cam.fov / 2 * Math.PI / 180) + 40); cam.lookAt(0, z[1] / 2, R); cam.updateProjectionMatrix(); frame(performance.now()); return canvas.toDataURL("image/png"); } };
}
