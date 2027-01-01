// 1. Bend. The old page dims, a white sheet rises over it, and the new pictures come up from below bent like paper, then flatten.
import { MODELS, model, next, pic, img, media, chips, facts, enquiry, says, HAL, STATUS, LINKS, credit, logo, start, tween, rise, appear, calm, wait, $, $$, ease, span, state } from "../shared/core.js";
import { bend } from "./bend.js";
let paper = null; if (!calm.matches) try { paper = bend(); } catch (err) { console.warn("No WebGL here, so the pictures stay flat.", err); document.documentElement.classList.remove("gl"); $("#gl")?.remove(); }
const MOON = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0a8 8 0 1 0 8 8 6 6 0 0 1-8-8z"/></svg>', gl = (m, kind, grey = "") => pic(m, kind, `data-gl="${grey}"`);
const frame = (k, html) => `<header class="bar">${logo()}<a href="#home">${k === "home" ? "Index" : "← Index"}</a><nav aria-label="Main"><a href="#hal">Hal</a><a href="#enquire">Enquire</a></nav><button class="moon" type="button" aria-label="Swap black and white">${MOON}</button></header>${html}${k === "home" ? "" : `<footer class="tail"><div class="foot"><p><small>Devices</small>${MODELS.map(m => `<a href="#${m.id}">${m.name}</a>`).join(", ")}</p><p><small>On sale</small>Not yet</p><div class="links">${LINKS}<span>${credit("League Spartan and Inter Tight")}</span></div></div></footer>`}`;
const pages = {
  home: { title: "Halcyon", html: () => `<div class="home"><div class="left"><div><h1 data-rise>Rowing<br>devices</h1><p data-rise>Four devices that measure your rowing.${matchMedia("(hover: hover)").matches ? " Move over a picture to see it in colour." : ""}</p></div>
<div class="foot"><p><small>Contact</small><a href="#enquire">Send an enquiry</a></p><p><small>On sale</small>Not yet</p><div class="links">${LINKS}<span>© 2027 Halcyon</span></div></div></div>
<div class="stack">${["photo", "close"].flatMap(k => MODELS.map(m => `<a href="#${m.id}" aria-label="${m.name}">${gl(m, k, "grey")}</a>`)).join("")}</div>
<nav class="index" aria-label="Devices"><p>Index</p>${MODELS.map((m, i) => `<a href="#${m.id}"${i === 2 ? ' class="on"' : ""} data-i="${m.id}">${m.name}</a>`).join("")}${pic(MODELS[2], "photo")}</nav></div>`,
    ready(v) { const box = $(".index", v), im = $("img", box); im.alt = ""; const show = e => { const a = e.target.closest("[data-i]"); if (!a) return; $$("[data-i]", box).forEach(x => x.classList.toggle("on", x === a)); const t = document.createElement("template"); t.innerHTML = pic(model(a.dataset.i)); im.src = t.content.firstChild.src; }; box.addEventListener("pointerover", show); box.addEventListener("focusin", show); } },
  hal: { title: "Hal", html: () => `<div class="page"><h1 data-rise>Hal<br>coaches</h1><div class="body">${HAL.map(t => `<p data-rise>${t}</p>`).join("")}${says()}</div></div>` },
  enquire: { title: "Enquire", html: () => `<div class="page"><h1 data-rise>Ask<br>about one</h1><div class="body"><p data-rise>${STATUS} We’d like to hear from rowers and clubs who want one. An enquiry isn’t an order and costs nothing.</p>${enquiry()}</div></div>` },
};
for (const m of MODELS) pages[m.id] = { title: m.name, html() {
  const n = next(m); return `<div class="one"><h1 data-rise>${m.name}</h1><ul class="strip" tabindex="0" aria-label="Pictures of ${m.name}"><li>${gl(m, "close")}</li><li>${gl(m)}</li><li><img data-gl src="${img(`plate-${m.id}.webp`)}" width="1600" height="976" alt="A line drawing of ${m.name} taken apart"></li><li><img data-gl src="${img(`night-${m.id}.webp`)}" width="1920" height="1080" alt="${m.name} beside dark water, with town lights behind"></li></ul><div class="move"><button type="button" data-step="-1" aria-label="Previous picture">←</button><button type="button" data-step="1" aria-label="Next picture">→</button></div>
<div class="meta"><p data-rise>${m.line}</p><p><small>Price</small>${m.cost}</p><p><small>Coaching</small>${m.row[1]}</p><p><small>Power</small>${m.row[3]}</p><a href="#${n.id}"><span><small>Next device</small>${n.name}</span><img src="${media(`photos/${n.id}-${n.colour.id}.webp`)}" alt="" width="1200" height="976"></a></div></div>
<section class="more"><h2>What it does</h2><div>${facts(m, true)}<p class="limit">${m.limit}</p>${chips(m)}<div class="acts"><a class="btn go" href="#enquire" data-want="${m.id}">Enquire about ${m.name}</a><span>${m.price}</span></div></div></section>`;
}, ready(v) {
  const s = $(".strip", v), step = d => { const w = s.children[1].offsetLeft - s.children[0].offsetLeft; s.scrollTo({ left: Math.round(s.scrollLeft / w + d) * w, behavior: calm.matches ? "instant" : "smooth" }); }; s.scrollLeft = s.children[1].offsetLeft - s.children[0].offsetLeft;
  $(".move", v).onclick = e => { const b = e.target.closest("[data-step]"); if (b) step(+b.dataset.step); }; s.addEventListener("keydown", e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); step(d); } });
} };
document.addEventListener("click", e => { if (e.target.closest(".moon")) { document.documentElement.classList.toggle("night"); paper?.kick(300); } });
const text = v => { rise(v, { delay: 60, step: 80, ms: 1000 }); appear([...$$(".bar,.index,.foot,.move,.meta>:not(p:first-child),.body>.ask,.says", v)], [{ opacity: 0 }, { opacity: 1 }], { delay: 160, step: 40 }); };
start({ pages, frame, access: { can: ["<b>Move the rows of pictures without swiping.</b> Use the arrow buttons under them, or the arrow keys."] },
  enter(v) { text(v); paper?.kick(1500); },
  async move({ old, view }) {
    const kind = $(".strip", view) ? "strip" : "stack"; old.classList.add("old"); view.style.visibility = "hidden"; let on = false; const words = t => { if (!on && t > .46) { on = true; view.style.visibility = ""; text(view); } };
    if (paper && !paper.lost) { paper.move = { old, view, t: 0, kind }; paper.kick(100); await tween(1900, t => { paper.move.t = t; words(t); }); paper.move = null; paper.kick(800); return; }
    // no WebGL: the same moves with plain page layers
    const shade = document.createElement("div"); shade.style.cssText = "position:fixed;inset:0;z-index:1;background:#2b2b2b;opacity:0"; old.after(shade); const ims = $$("[data-gl]", view); view.style.visibility = "";
    await tween(1700, t => { shade.style.opacity = ease.soft(span(t, 0, .34)) * .9; const up = ease.inOut(span(t, .06, .58)), side = 10 * (1 - ease.out(span(t, .2, .62))); view.style.clipPath = `inset(${100 * (1 - up)}% ${side}% 0)`; const k = 1 - ease.out(span(t, .34, 1)); ims.forEach(i => { i.style.transform = kind === "strip" ? `translateX(${k * 90}vw)` : `perspective(900px) translateY(${k * 90}vh) rotateX(${-k * 38}deg)`; }); if (!on && t > .46) { on = true; text(view); } }); shade.remove(); ims.forEach(i => { i.style.transform = ""; });
  } });
