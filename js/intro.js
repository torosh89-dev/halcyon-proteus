// The logo intro (media/intro.mp4). It opens and closes on the same drop of ink, and that drop becomes the Start button.
import { art } from "./art.js";
const box = document.querySelector("#intro"), film = box.querySelector(".film"), dot = box.querySelector(".dot"), calm = matchMedia("(prefers-reduced-motion: reduce)");
let ending = null, url = null;
const FILM = "media/intro.mp4", wait = ms => new Promise(r => setTimeout(r, ms));
export const skipIntro = () => { box.hidden = true; document.body.classList.remove("intro"); };

/** Play it. Phones only allow sound after a tap, so on opening it plays silently and offers sound; from Settings (tapped) it plays with sound. */
export async function playIntro(tapped) {
  let end; const over = ending = new Promise(r => { end = r; });
  box.hidden = false; box.className = ""; box.style.cssText = ""; dot.style.cssText = ""; document.body.classList.add("intro"); film.querySelectorAll("video,.still").forEach(x => x.remove());
  const v = document.createElement("video"), snd = box.querySelector("[data-sound]"), skip = box.querySelector("[data-skip]"); let late = 0, asked = !!tapped, began = false;
  v.playsInline = true; v.preload = "auto"; v.setAttribute("playsinline", ""); snd.hidden = true; snd.textContent = "Sound on";
  const quiet = on => { v.muted = v.defaultMuted = on; v.toggleAttribute("muted", on); }; quiet(!tapped);
  const slow = ms => new Promise((_, no) => setTimeout(() => no(new Error("too slow")), ms));
  const roll = async () => { await Promise.race([v.play(), slow(8000)]); began = true; clearTimeout(late); late = setTimeout(() => end("cut"), 40000); dot.style.opacity = ""; film.querySelector(".still")?.remove(); snd.textContent = "Sound on"; snd.hidden = !v.muted; };
  // Low Power Mode and Reduce Motion stop films that start by themselves, so show the logo with a button that plays it.
  const offer = () => { v.pause(); dot.style.opacity = 0; if (!film.querySelector(".still")) film.insertAdjacentHTML("beforeend", `<div class="still">${art("proteus")}${art("word")}${art("by")}</div>`); snd.textContent = "Play intro"; snd.hidden = false; clearTimeout(late); late = setTimeout(() => end("cut"), 6000); };
  const load = src => { v.src = src; if (!v.isConnected) film.append(v); };
  const whole = async () => { if (!url) { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000), r = await fetch(FILM, { signal: c.signal }); if (!r.ok) throw 0; const b = await r.blob(); clearTimeout(t); url = URL.createObjectURL(new Blob([b], { type: "video/mp4" })); } load(url); };
  const start = async () => {
    try { await roll(); } catch (e) {
      if (box.hidden || ending !== over) return;
      if (e?.name === "NotAllowedError") { if (!v.muted) { quiet(true); return start(); } return offer(); }
      try { await whole(); await roll(); } catch { if (!box.hidden && ending === over) offer(); }                 // the stream failed: fetch the whole film and try once more
    }
  };
  box.onclick = () => { if (began && !v.muted) return; if (began || asked || !film.querySelector(".still")) { if (began) { quiet(false); snd.hidden = true; v.play().catch(() => { quiet(true); v.play().catch(() => end("cut")); }); } return; } asked = true; clearTimeout(late); quiet(false); start().finally(() => { asked = false; }); };
  skip.onclick = e => { e.stopPropagation(); end("cut"); }; v.onended = () => end("done");
  const seen = () => { if (document.visibilityState === "visible" && began && v.paused && !v.ended) v.play().catch(() => end("cut")); }; document.addEventListener("visibilitychange", seen);
  load(FILM); if (calm.matches && !tapped) offer(); else start();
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
