// Moulds the brand's figures (the logo's kingfisher, and three from the intro) into thick varnished pieces and photographs each from four sides.
// Start tools/serve.mjs first, then node tools/site-figures.mjs (needs Playwright and ffmpeg).
import { createRequire } from "node:module"; import { writeFileSync, rmSync, readFileSync } from "node:fs"; import { execFileSync } from "node:child_process"; import { tmpdir } from "node:os"; import { join } from "node:path";
const { chromium } = createRequire("/")("playwright"), b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), p = await b.newPage();
p.on("pageerror", e => console.log("page:", e.message)); await p.goto("http://localhost:5190/site/settings.js");
const bird = readFileSync("site/index.html", "utf8").match(/<g class="b"[^>]*>\s*<path[^>]*\sd="([^"]+)"|<path class="b"[^>]*\sd="([^"]+)"/); if (!bird) throw new Error("no kingfisher in site/index.html");
const pics = await p.evaluate(async bird => {
  const T = await import("/site/vendor/three.module.min.js"), { room } = await import("/site/js/stage.js"), { FIG } = await import("/site/js/figures.js");
  const c = document.createElement("canvas"), r = new T.WebGLRenderer({ canvas: c, alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(560, 560, false); r.toneMapping = T.NeutralToneMapping;
  const s = new T.Scene(), cam = new T.PerspectiveCamera(24, 1, 1, 3000), lamp = new T.DirectionalLight("#fff3e2", 2.2); s.environment = room(r); lamp.position.set(-200, 400, 300); s.add(lamp); cam.position.z = 640;
  const solid = d => {
    const path = new T.ShapePath(); let x = 0, y = 0, sx = 0, sy = 0;
    for (const [, k, a] of d.matchAll(/([MLCZHV])([^MLCZHV]*)/g)) {
      const n = (a.match(/-?\d*\.?\d+/g) || []).map(Number);
      if (k === "Z") { path.currentPath.lineTo(sx, sy); continue; }
      if (k === "H" || k === "V") { for (const v of n) { k === "H" ? x = v : y = -v; path.lineTo(x, y); } continue; }
      for (let i = 0; i < n.length; i += k === "C" ? 6 : 2) { const q = n.slice(i, i + 6).map((v, j) => j % 2 ? -v : v); if (k === "C") { path.bezierCurveTo(...q); [x, y] = q.slice(4); } else { if (k === "M" && !i) { path.moveTo(q[0], q[1]); sx = q[0]; sy = q[1]; } else path.lineTo(q[0], q[1]); [x, y] = q; } }
    }
    const rings = path.subPaths.map(q => q.getPoints(6).filter((v, i, a) => !i || v.distanceTo(a[i - 1]) > .01)).filter(q => q.length > 3).sort((a, b) => Math.abs(T.ShapeUtils.area(b)) - Math.abs(T.ShapeUtils.area(a))), flat = [new T.Shape(rings[0])]; flat[0].holes = rings.slice(1).map(q => new T.Path(q)); const box = new T.Box2(); flat.forEach(f => f.getPoints().forEach(v => box.expandByPoint(v))); const size = box.getSize(new T.Vector2()), u = Math.max(size.x, size.y) / 200;
    const g = new T.ExtrudeGeometry(flat, { depth: 12 * u, bevelThickness: 9 * u, bevelSize: 2.6 * u, bevelOffset: -.6 * u, bevelSegments: 7, curveSegments: 5 }); g.center(); g.scale(1 / u, 1 / u, 1 / u); return g;
  };
  const out = {};
  for (const [name, d, tint] of [["hoopoe", bird, "#b23a10"], ["aetos", FIG.lion[2], "#5a140a"], ["proteus", FIG.proteus[2], "#14514f"], ["bowseye", FIG.seal[2], "#2b3d78"]]) {
    const m = new T.Mesh(solid(d), new T.MeshPhysicalMaterial({ color: tint, roughness: .38, clearcoat: 1, clearcoatRoughness: .05 })); s.add(m);
    [[-.35, .75, .3], [.3, -.7, -.35], [-.5, -.55, .55], [.45, .6, -.2]].forEach(([x, y, z], i) => { m.rotation.set(x, y, z); r.render(s, cam); out[`${name}-${i + 1}`] = c.toDataURL(); }); s.remove(m);
  }
  return out;
}, bird[1] || bird[2]);
for (const [n, d] of Object.entries(pics)) { const t = join(tmpdir(), `fig-${n}.png`); writeFileSync(t, Buffer.from(d.split(",")[1], "base64")); execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", t, "-c:v", "libwebp", "-q:v", "80", `site/media/figures/${n}.webp`]); rmSync(t); }
await b.close();
