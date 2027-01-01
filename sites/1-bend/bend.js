// Draws every picture marked data-gl as a sheet of paper that can bend, plus the liquid cursor. The real <img> stays underneath for
// reading aloud, clicking and saving; if WebGL is missing, the site shows those instead. Plain WebGL, no library.
import { $$, calm, clamp, mix, ease, span } from "../shared/core.js";
const N = 12, VERT = `attribute vec2 p;uniform vec4 R;uniform vec2 V,C;uniform float roll,curve;varying vec2 uv,at;void main(){uv=p;vec2 q=R.xy+p*R.zw;
float d=smoothstep(.1,1.35,q.y/V.y),k=roll*d*d*2.1,cx=mix(C.x,V.x*.5,.3);q.x=cx+(q.x-cx)*(1.+k);q.y+=roll*(1.-cos(p.y*2.2))*R.w*.12;
float u=(q.x-V.x*.5)/V.x;q.y=C.y+(q.y-C.y)*(1.+curve*u*u*3.2);at=q;gl_Position=vec4(q.x/V.x*2.-1.,1.-q.y/V.y*2.,0.,1.);}`,
FRAG = `precision highp float;varying vec2 uv,at;uniform sampler2D T;uniform vec4 crop,flat_;uniform float grey,dim,mode;uniform vec3 P[${N}];
float blob(vec2 s){float best=1e5;for(int i=0;i<${N - 1};i++){vec2 a=P[i].xy,b=P[i+1].xy-a;float h=clamp(dot(s-a,b)/max(dot(b,b),.001),0.,1.),d=length(s-a-b*h)-mix(P[i].z,P[i+1].z,h);float m=clamp(.5+.5*(best-d)/26.,0.,1.);best=mix(best,d,m)-26.*m*(1.-m);}return 1.-smoothstep(-.8,.8,best+(P[0].z>1.?0.:99.));}
void main(){if(mode>1.5){float b=blob(at);gl_FragColor=vec4(flat_.rgb*b,b);return;}if(mode>.5){gl_FragColor=flat_;return;}
vec3 c=texture2D(T,crop.xy+uv*crop.zw).rgb;float g=dot(c,vec3(.3,.59,.11));g=clamp((g-.5)*1.2+.5,0.,1.);c=mix(c,vec3(g),grey*(1.-blob(at)));gl_FragColor=vec4(mix(c,vec3(.13),dim),1.);}`;
export function bend() {
  const cv = document.createElement("canvas"); cv.id = "gl"; const gl = cv.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true }); if (!gl) return null;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; }, pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr);
  const U = Object.fromEntries(["R", "V", "C", "roll", "curve", "T", "crop", "flat_", "grey", "dim", "mode", "P"].map(n => [n, gl.getUniformLocation(pr, n)])), G = 28, v = [], ix = []; for (let y = 0; y <= G; y++) for (let x = 0; x <= G; x++) v.push(x / G, y / G); for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { const a = y * (G + 1) + x; ix.push(a, a + 1, a + G + 1, a + 1, a + G + 2, a + G + 1); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, "p"); gl.vertexAttribPointer(gl.getAttribLocation(pr, "p"), 2, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const tex = new Map(), look = i => { if (!i.complete || !i.naturalWidth) { if (!i.dataset.w8) { i.dataset.w8 = 1; i.addEventListener("load", () => kick(400)); } return null; } const k = i.currentSrc; let t = tex.get(k); if (!t) { t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, i); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); tex.set(k, t); } return t; };
  const css = n => { const m = getComputedStyle(document.documentElement).getPropertyValue(n).trim().match(/[0-9a-f]{1,2}/gi), h = m.join(""), f = h.length === 3 ? [...h].map(c => c + c) : h.match(/../g); return f.slice(0, 3).map(x => parseInt(x, 16) / 255); };
  let W = 0, H = 0, raf = 0, until = 0, mouse = null, over = false, size = 0, pace = 0, paceX = 0, lastY = 0, lastX = 0; const tail = Array.from({ length: N }, () => [-999, -999, 0]);
  const S = { move: null }; // while pages change: { old, view, t, kind }
  const fit = () => { const d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; gl.viewport(0, 0, cv.width, cv.height); kick(200); };
  const quad = (r, m, col) => { gl.uniform4f(U.R, ...r); gl.uniform2f(U.C, W / 2, H / 2); gl.uniform1f(U.roll, 0); gl.uniform1f(U.curve, 0); gl.uniform1f(U.mode, m); gl.uniform4f(U.flat_, ...col, 1); gl.drawElements(gl.TRIANGLES, ix.length, gl.UNSIGNED_SHORT, 0); };
  function pictures(view, o) { // o: dim, roll, curve, shift(i, n) -> [x, y, roll, curve]
    $$("[data-gl]", view).forEach((im, i) => {
      const r = im.getBoundingClientRect(), [dx, dy, ro, cu] = o.shift ? o.shift(i, r) : [0, 0, 0, 0], x = r.left + dx, y = r.top + dy; if (x > W * 1.6 || x + r.width < -W * .6 || y > H * 1.5 || y + r.height < -H * .5 || !r.width) return; const t = look(im); if (!t) return;
      const a = r.width / r.height, b = im.naturalWidth / im.naturalHeight, cw = a < b ? a / b : 1, ch = a < b ? 1 : b / a; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform4f(U.R, x, y, r.width, r.height); gl.uniform2f(U.C, x + r.width / 2, y + r.height / 2); gl.uniform4f(U.crop, (1 - cw) / 2, (1 - ch) / 2, cw, ch); gl.uniform1f(U.roll, ro + o.roll); gl.uniform1f(U.curve, cu + o.curve);
      if (im.dataset.gl === "grey") { const to = matchMedia("(hover: hover)").matches && !im.parentNode.matches(":focus-visible") ? 1 : clamp(Math.abs(r.top + r.height / 2 - H / 2) / (H * .5) * 2.4 - .7); im._g = im._g === undefined ? to : mix(im._g, to, .12); gl.uniform1f(U.grey, im._g); } else gl.uniform1f(U.grey, 0); gl.uniform1f(U.dim, o.dim || 0); gl.uniform1f(U.mode, 0); gl.drawElements(gl.TRIANGLES, ix.length, gl.UNSIGNED_SHORT, 0);
    });
  }
  function draw(now) {
    raf = 0; const y = scrollY, strip = document.querySelector(".view:not(.old) .strip"), x = strip?.scrollLeft || 0; pace = mix(pace, clamp(Math.abs(y - lastY) / 90), .18); paceX = mix(paceX, clamp(Math.abs(x - lastX) / 120), .18); lastY = y; lastX = x; if (calm.matches) pace = paceX = 0; if (pace > .004 || paceX > .004) until = Math.max(until, now + 200);
    if (mouse) { let fast = 0; tail.forEach((p, i) => { const [tx, ty] = i ? tail[i - 1] : mouse, k = calm.matches ? 1 : i ? .44 : .34, ox = p[0], oy = p[1]; p[0] = mix(p[0], tx, k); p[1] = mix(p[1], ty, k); if (!i && !calm.matches) fast = Math.hypot(p[0] - ox, p[1] - oy); }); const want = Math.min(W * .05, 74) * (over ? .8 : 0) + Math.min(fast * 2.4, W * .05); size = mix(size, want, calm.matches ? 1 : want > size ? .2 : .07); tail.forEach((p, i) => { p[2] = size * (1 - (i / (N - 1)) ** 1.2 * .96); }); if (size > .6) until = Math.max(until, now + 100); }
    gl.uniform2f(U.V, W, H); gl.uniform1i(U.T, 0); gl.uniform3fv(U.P, tail.flat()); const m = S.move, bg = css("--bg");
    if (!m) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (size > .6) quad([0, 0, W, H], 2, css("--wet")); pictures(document.querySelector(".view"), { roll: pace * .5, curve: paceX * .5 }); }
    else {
      const t = m.t, dim = ease.soft(span(t, 0, .34)), up = ease.inOut(span(t, .06, .56)), top = H * (1 - up), side = W * .1 * (1 - ease.out(span(t, .2, .6))), g = bg.map(c => mix(c, .17, dim)); gl.clearColor(...g, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      pictures(m.old, { dim: dim * .8, roll: 0, curve: 0, shift: () => [0, -H * .06 * up, 0, 0] }); quad([side, top, W - side * 2, H], 1, bg); m.old.style.clipPath = `path(evenodd,"M0 0H${W}V${H}H0ZM${side} ${top}H${W - side}V${H}H${side}Z")`; m.old.style.opacity = 1 - dim * .75;
      pictures(m.view, { roll: 0, curve: 0, shift: (i, r) => { const k = ease.out(span(t, .36 + Math.min(i, 3) * .035, .97)); return m.kind === "strip" ? [W * 1.3 * (1 - k), 0, 0, (1 - k) * 1.5] : [0, H * 1.02 * (1 - k), (1 - k) * 1.25, 0]; } });
    }
    if (S.move || now < until) raf = requestAnimationFrame(draw);
  }
  document.addEventListener("arrive", () => { over = false; });
  const kick = ms => { until = Math.max(until, performance.now() + ms); raf ||= requestAnimationFrame(draw); };
  addEventListener("pointermove", e => { if (e.pointerType === "touch") return; if (!mouse) tail.forEach(p => { p[0] = e.clientX; p[1] = e.clientY; }); mouse = [e.clientX, e.clientY]; over = !!e.target.closest?.(".stack a"); kick(1200); }, { passive: true }); document.documentElement.addEventListener("pointerleave", () => { over = false; kick(900); });
  addEventListener("resize", fit); addEventListener("scroll", () => kick(500), { passive: true }); document.addEventListener("scroll", () => kick(500), { passive: true, capture: true }); document.addEventListener("focusin", () => kick(600)); document.addEventListener("dye", () => { kick(1500); setTimeout(() => kick(600), 400); });
  cv.addEventListener("webglcontextlost", e => { e.preventDefault(); document.documentElement.classList.remove("gl"); cv.remove(); S.lost = true; }); document.body.prepend(cv); document.documentElement.classList.add("gl"); fit(); return Object.assign(S, { kick });
}
