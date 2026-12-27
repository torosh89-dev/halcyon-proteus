// The logo intro (media/intro.mp4). It opens and closes on the same drop of ink, and that drop becomes the Start button.
import { art } from "./art.js";
const box = document.querySelector("#intro"), film = box.querySelector(".film"), dot = box.querySelector(".dot"), calm = matchMedia("(prefers-reduced-motion: reduce)");
let ending = null, url = null;
const wait = ms => new Promise(r => setTimeout(r, ms));
export const skipIntro = () => { box.hidden = true; document.body.classList.remove("intro"); };

/** Play it. Phones only allow sound after a tap, so on opening it plays silently and offers sound; from Settings it plays with sound. */
export async function playIntro() {
  let end; const over = ending = new Promise(r => { end = r; });
  box.hidden = false; box.className = ""; box.style.cssText = ""; dot.style.cssText = ""; document.body.classList.add("intro");
  const v = document.createElement("video"), snd = box.querySelector("[data-sound]"), skip = box.querySelector("[data-skip]"); v.playsInline = true; v.preload = "auto"; v.setAttribute("playsinline", ""); snd.hidden = true;
  const sound = () => { if (!v.muted) return; v.muted = false; snd.hidden = true; v.play().catch(() => { v.muted = true; v.play().catch(() => end("cut")); }); };
  const seen = () => { if (document.visibilityState === "visible" && v.paused && !v.ended) v.play().catch(() => end("cut")); };
  skip.onclick = e => { e.stopPropagation(); end("cut"); }; box.onclick = sound; v.onended = () => end("done"); v.onerror = () => end("cut"); document.addEventListener("visibilitychange", seen);
  const still = async () => { dot.style.opacity = 0; film.insertAdjacentHTML("beforeend", `<div class="still">${art("proteus")}${art("word")}${art("by")}</div>`); await wait(1500); end("cut"); };
  let late = 0;
  (async () => {
    if (calm.matches) return still();
    try {
      if (!url) { const c = new AbortController(), t = setTimeout(() => c.abort(), 6000), r = await fetch("media/intro.mp4", { signal: c.signal }); if (!r.ok) throw 0; const b = await r.blob(); clearTimeout(t); url = URL.createObjectURL(new Blob([b], { type: "video/mp4" })); }
      if (ending !== over || box.hidden) return; v.src = url; film.append(v);
      try { await v.play(); } catch { v.muted = true; await v.play(); snd.hidden = false; }
      late = setTimeout(() => end("cut"), 40000);
    } catch { still(); }                                   // no signal on the very first open, or low power mode: show the logo and move on
  })();
  const how = await over; clearTimeout(late); document.removeEventListener("visibilitychange", seen); box.onclick = null;
  const go = document.querySelector("#start"), a = dot.getBoundingClientRect(), b = go?.getBoundingClientRect();
  document.body.classList.remove("intro");
  if (how === "done" && b?.width && b.bottom < innerHeight) {
    v.remove(); box.classList.add("land"); go.classList.add("wet");
    await dot.animate([{ transform: "none" }, { transform: `translate(${b.x + b.width / 2 - a.x - a.width / 2}px,${b.y + b.height / 2 - a.y - a.height / 2}px) scale(${b.width / a.width})` }], { duration: 720, easing: "cubic-bezier(.6,0,.2,1)", fill: "forwards" }).finished.catch(() => {});
    go.classList.remove("wet");
  } else { v.pause(); box.classList.add("gone"); await wait(260); }
  box.hidden = true; v.remove(); film.querySelector(".still")?.remove(); dot.getAnimations().forEach(x => x.cancel()); v.removeAttribute("src"); v.load();
}
