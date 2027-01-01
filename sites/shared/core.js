// What the seven Halcyon sites share: the devices, the page changer, the enquiry form, Hal's voice, the policies and consent.
// Each site's own folder holds its look (site.css) and its pages and page transition (site.js).
import { COLOURS } from "../../site/js/colours.js";
import { calm, sync, roles, mover, ANSWER, statement } from "../../site/js/access.js";
import { LETTERS, BIRD } from "./mark.js";
export { calm };
export const media = p => new URL("../../site/media/" + p, import.meta.url).href, img = p => new URL("img/" + p, import.meta.url).href, audio = p => new URL("../../site/audio/" + p, import.meta.url).href;
export const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)], esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const hover = matchMedia("(hover: hover) and (pointer: fine)"), firm = window.HALCYON || {};

// ------------------------------------------------------------------ the four devices. The words match site/js/site.js
export const MODELS = [
  { id: "hoopoe", hue: "#f5b98b", deep: "#96300f", name: "Hoopoe", line: "The simple one. Four numbers, three keys and three AA batteries.", lead: "The simple one. Pace, stroke rate, distance and time on a screen you can read by daylight.", price: "Price to be announced", cost: "To be announced", alt: "a small device with a crest, three keys and a grey screen",
    facts: [["Split, stroke rate, distance and time,", "all on one screen you read by daylight."], ["Workouts and laps", "by distance, time or strokes, with rests."], ["About 25 hours of strokes", "saved on the device at 24 a minute. Send them to your phone over its own Wi-Fi."], ["Bluetooth heart rate", "from a strap or a watch that broadcasts it."]],
    limit: "It has no backlight, so it’s hard to read in the dark. It has no coaching.", row: ["Black and white, 128 × 64", "None", "Bluetooth", "3 AA batteries"] },
  { id: "aetos", hue: "#e98069", deep: "#5c0f06", name: "Aëtos", line: "The small one with a coach in it.", lead: "The small one. Hal talks you through your rate, rhythm and pace.", price: "Planned at about £329", cost: "About £329", alt: "a compact device with a wide black window, showing a split",
    facts: [["Hal in your ear.", "Spoken cues on rate, rhythm and pace, and a review when you finish."], ["A 2.7-inch screen", "made to be read in full sun."], ["Beach sprint steering.", "Mark the buoys, then follow the arrow. It counts you into each turn."], ["Every stroke kept", "on a memory card, ready for the app’s log."]],
    limit: "Turn calls are only as good as the GPS, usually a few metres out on open water.", row: ["Black and white, 2.7 inch, 400 × 240", "Hal, by voice", "Bluetooth", "Built-in, rechargeable"] },
  { id: "proteus", hue: "#a3cdc3", deep: "#0d4746", name: "Proteus", line: "The big one. It watches your stroke and tells you what to change.", lead: "The big one. Its camera reads your body, and Hal tells you what to change.", price: "Planned at about £799", cost: "About £799", alt: "a large device with a wide screen, a camera above it and two side cameras",
    facts: [["A camera that reads your body.", "Hal checks legs, body, arms and layback against the stroke he wants to see."], ["A large touchscreen", "with your boat’s acceleration drawn live, stroke by stroke."], ["Hal in full.", "Coaching, race calls and answers to your questions."], ["Works with Bowseye", "to show what’s ahead of the boat."]],
    limit: "Many races restrict cameras and electronics. Check your event’s rules.", row: ["Colour touchscreen", "Hal, by voice and by camera", "To be confirmed", "Built-in, rechargeable"] },
  { id: "bowseye", hue: "#bcc6e6", deep: "#23356e", name: "Bowseye", line: "It looks where you can’t.", lead: "A camera for the bow. It spots boats, people and birds, and Proteus warns you about them.", price: "Price to be announced. Needs Proteus.", cost: "To be announced", alt: "a low pod with a hooded camera window, for the bow of a boat",
    facts: [["A camera behind the bow ball", "that spots boats, people and birds up to about 24 degrees either side."], ["Warnings at 12 and 6 seconds,", "shown on Proteus and called by Hal."], ["Sticks to the foredeck", "on a soft pad shaped for your boat, with a safety tether."], ["No filming to the cloud.", "The camera works out what it sees inside the pod."]],
    limit: "It’s an aid, not a lookout. It can’t recognise logs, it can miss things, and it’s for flat, sheltered water only. Keep looking round.", row: ["Uses Proteus’s", "Hazard warnings only", "No", "USB power bank inside"] },
];
export const ROWS = ["Screen", "Coaching", "Heart rate", "Power", "Price"], STATUS = "None of the four is on sale yet. They’re designs with working software, and they haven’t been tested on the water.";
export const model = id => MODELS.find(m => m.id === id), next = m => MODELS[(MODELS.indexOf(m) + 1) % 4];
for (const m of MODELS) { const not = firm.notFor?.[m.id] || []; m.colours = COLOURS.filter(c => firm.colours?.[c.id] !== false && !not.includes(c.id)); if (!m.colours.length) m.colours = [COLOURS[0]]; m.colour = m.colours[0]; }

// ------------------------------------------------------------------ pictures and colours
// kind: "photo" on its coloured backdrop, "close" the close-up, "cut" the device alone
const src = (m, kind) => kind === "cut" ? img(`cut-${m.id}-${m.colour.id}.webp`) : media(`photos/${m.id}-${m.colour.id}${kind === "close" ? "-close" : ""}.webp`);
const alt = (m, kind) => `${m.name} in ${m.colour.name.toLowerCase()}: ${kind === "close" ? "a close-up" : m.alt}`;
export const pic = (m, kind = "photo", more = "") => `<img src="${src(m, kind)}" alt="${alt(m, kind)}" data-pic="${m.id}" data-kind="${kind}" width="1200" height="976" ${more}>`;
export const chips = (m, where = "page") => m.colours.length < 2 ? "" : `<fieldset class="chips"><legend>Colour: <b data-tint="${m.id}">${m.colour.name}</b></legend><div>${m.colours.map(c => `<label title="${c.name}"><input type="radio" name="${where}-${m.id}" value="${c.id}" data-dye="${m.id}" aria-label="${c.name}"${c === m.colour ? " checked" : ""}><i style="--chip:${c.chip}"></i></label>`).join("")}</div></fieldset>`;
// each fact reads as one sentence; stacked, its first part becomes a heading, so the joining comma goes and the rest starts with a capital
export const facts = (m, stacked) => `<ul class="facts">${m.facts.map(([a, b]) => `<li><b>${stacked ? a.replace(/[,.]$/, "") : a}</b> ${stacked ? b[0].toUpperCase() + b.slice(1) : b}</li>`).join("")}</ul>`;
export const table = (cls = "stack") => `<table class="${cls}"><thead><tr><th>Model</th>${ROWS.map(r => `<th>${r}</th>`).join("")}</tr></thead><tbody>${MODELS.map(m => `<tr><th scope="row"><a href="#${m.id}">${m.name}</a></th>${[...m.row, m.cost].map((v, i) => `<td data-l="${ROWS[i]}"><span>${v}</span></td>`).join("")}</tr>`).join("")}</tbody></table>`;
function dye(m, id) {
  const c = m.colours.find(c => c.id === id); if (!c || c === m.colour) return; m.colour = c;
  $$(`[data-dye="${m.id}"]`).forEach(r => { if (r.type === "radio") r.checked = r.value === id; else r.value = id; }); $$(`[data-tint="${m.id}"]`).forEach(b => { b.textContent = c.name; });
  $$(`[data-pic="${m.id}"]`).forEach(p => { p.src = src(m, p.dataset.kind); p.alt = alt(m, p.dataset.kind); }); document.dispatchEvent(new CustomEvent("dye", { detail: m }));
}
document.addEventListener("change", e => { const id = e.target.dataset?.dye; if (id) dye(model(id), e.target.value); });

// ------------------------------------------------------------------ the logo: the lettering runs together, drop by drop, and rises as the kingfisher when you scroll
let marks = 0;
export const bird = (cls = "bird") => `<svg class="${cls}" viewBox="0 0 34 32" aria-hidden="true" fill="currentColor" fill-rule="evenodd">${BIRD}</svg>`;
export const logo = (where = "#home") => { const id = "run" + ++marks; return `<a class="logo" href="${where}" aria-label="Halcyon, home"><svg viewBox="0 0 106.500 32" aria-hidden="true" fill="currentColor" fill-rule="evenodd"><defs><filter id="${id}" x="-10" y="-10" width="140" height="56" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="0"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 18 -7"/></filter></defs><g class="ink" data-run="${id}"><g transform="translate(-42.20 2.200)">${LETTERS.map(l => `<g class="l">${l}</g>`).join("")}</g><circle r="0" cx="17" cy="15"/><g class="b" opacity="0">${BIRD}</g></g></svg></a>`; };
function morph(el) {
  const svg = $(".logo svg", el); if (!svg) return () => {}; const ink = $(".ink", svg), blur = $("feGaussianBlur", svg), drop = $("circle", svg), b = $(".b", svg), ls = $$(".l", svg), mids = ls.map(l => { const q = l.getBBox(); return [q.x + q.width / 2, q.y + q.height / 2]; }), home = [17 + 42.2, 13];
  const clamp = x => Math.min(1, Math.max(0, x)), ease = x => x * x * (3 - 2 * x); let shown = -1, want = 0, raf = 0;
  const draw = p => {
    ls.forEach((l, i) => { const k = ease(clamp((p - (ls.length - 1 - i) * .09) / .42)), [x, y] = mids[i], s = 1 - .72 * k; l.setAttribute("transform", `translate(${(home[0] - x) * k + x * (1 - s)} ${(home[1] - y) * k + y * (1 - s)}) scale(${s})`); l.setAttribute("opacity", p > .82 ? 0 : 1); });
    drop.setAttribute("r", (9.5 * Math.sin(Math.PI * clamp((p - .3) / .7))).toFixed(2)); const q = ease(clamp((p - .55) / .45)); b.setAttribute("opacity", q > 0 ? 1 : 0); b.setAttribute("transform", `translate(${17 * (1 - q)} ${16 * (1 - q)}) scale(${q || .001})`);
    if (p > .004 && p < .996) { ink.setAttribute("filter", `url(#${ink.dataset.run})`); blur.setAttribute("stdDeviation", (.25 + 1.5 * Math.sin(Math.PI * p)).toFixed(2)); } else ink.removeAttribute("filter");
  };
  const step = () => { raf = 0; shown += (want - shown) * .22; if (Math.abs(want - shown) < .003) shown = want; draw(shown); if (shown !== want) raf = requestAnimationFrame(step); };
  return y => { want = clamp(y / 190); if (calm.matches || shown < 0) { want = shown < 0 ? want : Math.round(want); if (want !== shown) draw(shown = want); } else if (!raf && want !== shown) raf = requestAnimationFrame(step); };
}

// ------------------------------------------------------------------ motion helpers
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, span = (t, a, b) => clamp((t - a) / (b - a));
export const ease = { out: x => 1 - (1 - x) ** 4, inOut: x => x < .5 ? 8 * x ** 4 : 1 - (-2 * x + 2) ** 4 / 2, soft: x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2, in: x => x ** 3, line: x => x };
// run f(progress 0..1) every frame for ms. Nothing can leave it hanging: a hidden tab finishes it straight away.
export const tween = (ms, f, e = ease.line) => new Promise(done => { const t0 = performance.now(); let over = false; const end = () => { if (over) return; over = true; f(1); document.removeEventListener("visibilitychange", hid); done(); }, hid = () => { if (document.hidden) end(); }; document.addEventListener("visibilitychange", hid); if (document.hidden) return end(); const step = t => { if (over) return; const p = clamp((t - t0) / ms); if (p === 1) return end(); f(e(p)); requestAnimationFrame(step); }; f(e(0)); requestAnimationFrame(step); });
export const wait = ms => new Promise(r => setTimeout(r, ms));
// Split a heading or paragraph into words, each in its own mask, so lines can rise into place whatever width they wrap at.
export function words(el) { if (el.dataset.cut) return $$(".w > i", el); el.dataset.cut = 1; const walk = n => { for (const c of [...n.childNodes]) if (c.nodeType === 3) { const f = document.createDocumentFragment(); for (const bit of c.textContent.split(/(\s+)/)) if (!bit) continue; else if (/^\s+$/.test(bit)) f.append(" "); else { const w = document.createElement("span"), i = document.createElement("i"); w.className = "w"; i.textContent = bit; w.append(i); f.append(w); } c.replaceWith(f); } else if (c.nodeType === 1 && !c.matches("svg,img,picture")) walk(c); }; walk(el); return $$(".w > i", el); }
export function rise(root, { delay = 0, step = 70, ms = 900, from = "translateY(112%)", q = "[data-rise]" } = {}) {
  if (calm.matches) return; let base = delay;
  for (const el of $$(q, root)) { if (!el.dataset.cut) el.plain = el.innerHTML; const ws = words(el), runs = el.runs = []; let line = -1, y = null; for (const w of ws) { const top = w.parentNode.offsetTop; if (y === null || Math.abs(top - y) > 8) { line++; y = top; } runs.push(w.animate([{ transform: from }, { transform: "none" }], { duration: ms, delay: base + line * step, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" }).finished); } base += (line + 1) * step;
    Promise.allSettled(runs).then(() => { if (el.runs === runs) { el.innerHTML = el.plain; delete el.dataset.cut; } }); }   // whole sentences again, which screen readers handle better than loose words
}
export const appear = (els, kf, { delay = 0, step = 60, ms = 700, easing = "cubic-bezier(.16,1,.3,1)" } = {}) => { if (!calm.matches) els.forEach((el, i) => el.animate(kf, { duration: ms, delay: delay + i * step, easing, fill: "backwards" })); };

// ------------------------------------------------------------------ what this browser remembers, and only with permission
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is off: nothing is kept */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* same */ } } };
const KEY = "halcyon-consent", PREFS = "halcyon-prefs", HALF_YEAR = 182 * 864e5;
let consent = store.get(KEY); if (!consent || !(Date.now() - consent.at < HALF_YEAR)) { consent = null; store.del(KEY); store.del(PREFS); }
export let last = model(consent?.prefs && store.get(PREFS)?.model) || null;
const remember = () => { if (consent?.prefs && last) store.set(PREFS, { model: last.id }); };
const box = document.createElement("section"); box.id = "consent"; box.hidden = true; box.setAttribute("aria-label", "Cookies"); let back = null;
const decide = prefs => { consent = { prefs, at: Date.now() }; store.set(KEY, consent); if (prefs) remember(); else store.del(PREFS); box.hidden = true; if (back?.isConnected) back.focus(); back = null; };
function ask() { box.innerHTML = `<h2>Can we remember your place?</h2><p>With your permission, this site saves the device you last looked at in your browser, so your enquiry starts with it. We don’t use advertising or tracking cookies.</p><div class="acts"><button class="btn" type="button" data-c="yes">Allow</button><button class="btn" type="button" data-c="no">Don’t allow</button></div><div class="links"><button type="button" data-c="more">Choose</button><a href="#cookies">Cookie policy</a></div>`; box.hidden = false; }
function choose() { box.innerHTML = `<h2 tabindex="-1">Cookie choices</h2><div class="opt" role="switch" aria-checked="true" aria-disabled="true"><span>Needed<small>Remembers the choice you make here for six months.</small></span><i class="sw"></i></div><button class="opt" type="button" role="switch" aria-checked="${!!consent?.prefs}" data-c="flip"><span>Preferences<small>Remembers the device you last looked at.</small></span><i class="sw"></i></button><div class="acts"><button class="btn" type="button" data-c="save">Save</button><button class="btn" type="button" data-c="no">Refuse all</button></div><div class="links"><a href="#cookies">Cookie policy</a></div>`; box.hidden = false; $("h2", box).focus(); }
box.addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (!b) return; const c = b.dataset.c; if (c === "yes") decide(true); else if (c === "no") decide(false); else if (c === "more") choose(); else if (c === "flip") b.setAttribute("aria-checked", b.getAttribute("aria-checked") !== "true"); else decide($("[data-c=flip]", box).getAttribute("aria-checked") === "true"); });
document.addEventListener("click", e => { const b = e.target.closest("[data-choices]"); if (b) { back = b; choose(); } });

// ------------------------------------------------------------------ Hal
const SAYS = [["slide", "Longer, slower slide."], ["fade", "Don’t let it fade."], ["bank", "Every stroke’s money in the bank."], ["rushing", "Why does rushing the slide matter?", "Ask him this and he explains"]];
const ICON = { play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.500v15l13-7.500z"/></svg>', stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1.500"/></svg>' };
export const HAL = ["Hal is the voice in Aëtos, Proteus and the app. He listens to your rhythm through the motion sensor, picks one thing to fix, and says it in a few words. Ask him why and he explains.", "He works with no signal. His voice is made by a computer, and it’s the same recording you’ll hear in the boat."];
export const says = () => `<ul class="says">${SAYS.map(([k, t, n]) => `<li><button type="button" data-say="${k}"><i>${ICON.play}</i><span>${t}${n ? `<small>${n}</small>` : ""}</span></button></li>`).join("")}</ul>${ANSWER}<p class="heard" role="status"></p>`;
let voice = null, saying = null; export const quiet = () => { voice?.pause(); if (saying) { $("i", saying).innerHTML = ICON.play; saying.classList.remove("on"); } saying = null; };
document.addEventListener("click", e => { const b = e.target.closest("[data-say]"); if (!b) return; const same = b === saying, heard = $(".heard", b.closest(".view")); quiet(); heard.textContent = ""; if (same) return; saying = b; b.classList.add("on"); $("i", b).innerHTML = ICON.stop; voice = new Audio(audio(b.dataset.say + ".mp3")); voice.onended = quiet; voice.play().catch(err => { if (err.name !== "AbortError") { quiet(); heard.textContent = "Your browser wouldn’t play that. Try again with the sound on."; } }); });

// ------------------------------------------------------------------ the enquiry. What you type stays while you move between pages
const draft = {}; let want = new Set();
export const enquiry = () => { if (!want.size && last) want.add(last.id); return `<form class="ask" novalidate><p class="fine">Pick at least one device, and give your name and email.</p><fieldset><legend>Which ones?</legend><div class="picks">${MODELS.map(m => `<label for="want-${m.id}"><input type="checkbox" id="want-${m.id}" value="${m.id}"${want.has(m.id) ? " checked" : ""}><span>${m.name}</span></label>`).join("")}</div><div class="tints">${MODELS.map(m => m.colours.length < 2 ? "" : `<label for="tint-${m.id}"${want.has(m.id) ? "" : " hidden"}>${m.name} colour<select id="tint-${m.id}" data-dye="${m.id}">${m.colours.map(c => `<option value="${c.id}"${c === m.colour ? " selected" : ""}>${c.name}</option>`).join("")}</select></label>`).join("")}</div></fieldset>
<label for="who">Your name<input id="who" autocomplete="name" required value="${esc(draft.who || "")}"></label><label for="mail">Your email<input id="mail" type="email" autocomplete="email" required value="${esc(draft.mail || "")}"></label><label for="more">Anything else? <span>Your club, your boat, what you’d use it for</span><textarea id="more" rows="3">${esc(draft.more || "")}</textarea></label>
<p class="fine">We only use this to reply to you. See the <a href="#privacy">privacy policy</a>.</p><button class="btn go">Write my enquiry</button><div class="sent" id="sent" role="status"></div></form>`; };
document.addEventListener("input", e => { if (e.target.closest(".ask") && ["who", "mail", "more"].includes(e.target.id)) draft[e.target.id] = e.target.value; });
document.addEventListener("change", e => { const t = e.target; if (!t.closest?.(".picks")) return; want[t.checked ? "add" : "delete"](t.value); const c = $("#tint-" + t.value); if (c) c.parentNode.hidden = !t.checked; });
document.addEventListener("click", e => { const w = e.target.closest("[data-want]"); if (w) { want.add(w.dataset.want); const c = $("#want-" + w.dataset.want); if (c && !c.checked) c.click(); } });
document.addEventListener("submit", e => {
  const f = e.target; if (!f.matches(".ask")) return; e.preventDefault(); const out = $(".sent", f), who = $("#who", f), mail = $("#mail", f), more = $("#more", f).value.trim(), list = MODELS.filter(m => want.has(m.id)).map(m => m.colours.length < 2 ? m.name : `${m.name} in ${m.colour.name.toLowerCase()}`), bad = [];
  for (const [x, ok] of [[who, who.value.trim()], [mail, /^\S+@\S+\.\S+$/.test(mail.value.trim())]]) { x.setAttribute("aria-invalid", !ok); x.removeAttribute("aria-describedby"); if (!ok) bad.push(x); } bad[0]?.setAttribute("aria-describedby", "sent");
  if (!list.length || bad.length) { out.textContent = !list.length ? "Pick at least one device." : bad.includes(who) ? "Add your name, so we know who’s asking." : "Check your email address, so we can reply."; (list.length ? bad[0] : $(".picks input", f)).focus(); return; }
  const text = `Devices: ${list.join(", ")}\nName: ${who.value.trim()}\nEmail: ${mail.value.trim()}${more ? `\n\n${more}` : ""}`;
  out.innerHTML = firm.email ? `<p>Here’s your enquiry. It isn’t sent until you email it to <b>${esc(firm.email)}</b>.</p><pre></pre><div class="acts"><a class="btn" href="mailto:${encodeURIComponent(firm.email)}?subject=${encodeURIComponent("Enquiry: " + list.join(", "))}&body=${encodeURIComponent(text)}">Open in email</a><button class="btn" type="button">Copy it</button></div>` : `<p>Here’s your enquiry. <b>It hasn’t been sent</b>, because our inbox isn’t open yet. Copy it to keep it.</p><pre></pre><button class="btn" type="button">Copy it</button>`;
  $("pre", out).textContent = text; const b = $("button", out); b.onclick = () => navigator.clipboard.writeText(text).then(() => { b.textContent = "Copied"; }, () => { b.textContent = "Select the text to copy it"; });
});

// ------------------------------------------------------------------ the policies
const fill = (v, what) => v ? esc(v) : `<span class="blank">${what}, to be added before launch</span>`;
export const POLICY = {
  privacy: ["Privacy policy", () => `<p>This site is built to know as little about you as it can. It has no accounts, no advertising and no visitor tracking.</p>
<h2>Who is responsible</h2><p>Halcyon is run by ${fill(firm.company, "Legal name")}. Write to ${fill(firm.address, "Postal address")} or email ${fill(firm.email, "Contact email")}. For the purposes of UK data protection law, we are the controller of the information described here.</p>
<h2>What we collect, and why</h2><ul><li><b>Your enquiry.</b> If you send us one, we get your name, your email address, the devices and colours you picked and anything you add. We use it to reply. The law lets us do this because you asked us to take steps before a possible purchase, and because we have a legitimate interest in answering.</li><li><b>Your preferences.</b> If you allow it, your browser remembers which device you last looked at. It stays in your browser and is never sent to us. This rests on your consent.</li><li><b>Connection records.</b> The company that hosts the site may briefly log your IP address, browser and the pages you asked for, to keep the service running and safe. This rests on a legitimate interest in security.</li></ul><p>Filling in the form sends nothing by itself. Your details reach us only when you email them.</p>
<h2>Who sees it</h2><p>We don’t sell your information or share it for marketing. Our email and hosting companies handle it for us. If one of them stores it outside the UK, it must be protected by safeguards that UK law accepts.</p>
<h2>How long we keep it</h2><p>We keep enquiries for up to 24 months after our last message to each other, then delete them. Preferences are removed from your browser after six months, the next time you visit, or as soon as you refuse them.</p>
<h2>The app and the devices</h2><p>The Proteus app and the devices are separate from this site. The app keeps your sessions, location and any video on your phone, and works out your stroke there. When you view the course map, the app requests map pictures from OpenStreetMap, which can see your IP address and the area you asked for.</p>
<h2>Your rights</h2><p>You can ask us for a copy of your information, or ask us to correct it, delete it, limit how we use it or pass it on. You can object to our use of it, and withdraw consent at any time. We’ll answer within one month, and it’s free.</p><p>If you’re unhappy with our answer, you can complain to the Information Commissioner’s Office at <a href="https://ico.org.uk/make-a-complaint/">ico.org.uk/make-a-complaint</a>.</p>
<h2>Children</h2><p>The site isn’t aimed at children under 13. If you’re under 18, ask a parent or your club before you send an enquiry.</p>
<h2>Changes</h2><p>If we change this policy, we’ll update it here and change the date. If a change needs your consent, we’ll ask first.</p>`],
  cookies: ["Cookie policy", () => `<p>This site doesn’t set any cookies of its own. It can save two small notes in your browser’s local storage, which the law treats in the same way. Nothing is shared with advertisers or used to follow you.</p>
<table class="stack"><thead><tr><th>Name</th><th>What it does</th><th>Needs your permission?</th><th>Lasts</th></tr></thead><tbody><tr><th scope="row">${KEY}</th><td data-l="Does"><span>Remembers the choice you made about cookies</span></td><td data-l="Permission"><span>No, it’s needed to respect your choice</span></td><td data-l="Lasts"><span>Six months</span></td></tr><tr><th scope="row">${PREFS}</th><td data-l="Does"><span>Remembers the device you last looked at</span></td><td data-l="Permission"><span>Yes. It’s off until you allow it</span></td><td data-l="Lasts"><span>Six months, or until you refuse</span></td></tr></tbody></table>
<h2>Change your mind</h2><p>You can change your choice whenever you like. Refusing doesn’t switch off any part of the site.</p><p><button class="btn go" type="button" data-choices>Cookie choices</button></p>
<h2>Other companies</h2><p>The site’s lettering, pictures and sound all come from the site itself, so no other company is contacted to show them. The service that hosts the site may set cookies it needs for security. Sites we link to have their own policies.</p>
<h2>In your browser</h2><p>You can also clear or block local storage and cookies in your browser’s privacy settings. The site still works.</p><p>For more about how we handle information, see the <a href="#privacy">privacy policy</a>.</p>`],
};
const policy = k => `<article class="policy"><h1 data-rise>${POLICY[k][0]}</h1><p class="date">${k === "accessibility" ? `Last checked ${esc(firm.checked || "")}` : `Last updated ${esc(firm.updated || "")}`}</p>${POLICY[k][1]()}</article>`;
export const LINKS = `<a href="#privacy">Privacy policy</a><a href="#cookies">Cookie policy</a><a href="#accessibility">Accessibility</a><button type="button" data-choices>Cookie choices</button>${mover()}`;
export const credit = fonts => `© 2027 Halcyon. Lettering in ${fonts}, under the SIL Open Font License.`;

// ------------------------------------------------------------------ drop-down menus: a button marked data-menu opens the .mega beside it
const shut = (focus = false) => $$("[data-menu][aria-expanded=true]").forEach(b => { b.setAttribute("aria-expanded", false); b.parentNode.classList.remove("open"); document.documentElement.classList.remove("menu"); if (focus) b.focus(); });
document.addEventListener("click", e => { const b = e.target.closest("[data-menu]"); if (b) { const on = b.getAttribute("aria-expanded") === "true"; shut(); if (!on) { b.setAttribute("aria-expanded", true); b.parentNode.classList.add("open"); document.documentElement.classList.add("menu"); } } else if (!e.target.closest(".mega") || e.target.closest("a")) shut(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") shut(true); });

// ------------------------------------------------------------------ the page changer
// pages: { name: { title, html(), ready?(view) } }. frame(name, html) puts the bar and footer round a page.
// access: { can, gaps } adds lines that are true of this site only to the accessibility statement.
// move({ old, view, from, to, back }) plays this site's transition: both are full-screen layers while it runs. enter(view) plays when the site first opens.
export const state = { at: null, view: null, moving: false };
export function start({ pages, frame, move, enter, still, access }) {
  POLICY.accessibility = ["Accessibility statement", () => statement({ firm, fill, ...access })];
  for (const k in POLICY) pages[k] ??= { title: POLICY[k][0], html: () => policy(k) };
  const skip = $(".skip"), top = document.createElement("nav"); top.setAttribute("aria-label", "Shortcuts"); skip.before(box, top); top.append(skip); skip.insertAdjacentHTML("afterend", mover("skip"));   // the keyboard meets these first
  let track = () => {}, queue = false; const seen = [];
  const read = () => { const k = location.hash.slice(1); return pages[k] ? k : "home"; };
  const make = k => { const v = document.createElement("div"); v.className = "view"; v.dataset.page = k; v.innerHTML = frame(k, `<main id="main">${pages[k].html()}</main>`); sync(v); roles(v); $$(`a[href="#${k}"]`, v).forEach(a => { if (!a.matches(".logo")) a.setAttribute("aria-current", "page"); }); return v; };
  const settle = (v, k, first) => { document.title = k === "home" ? document.documentElement.dataset.title : `${pages[k].title}, Halcyon`; track = morph(v); track(scrollY); if (model(k)) { last = model(k); remember(); } if (!first) { const h = $("h1", v) || $("main", v); h.tabIndex = -1; h.focus({ preventScroll: true }); } };
  const go = async () => {
    const to = read(), from = state.at; if (to === from) return; if (state.moving) { queue = true; return; } quiet();
    const old = state.view, view = make(to), y = scrollY, back = seen.at(-2) === to; if (back) seen.pop(); else seen.push(to);
    if (!old) { top.after(view); state.at = to; state.view = view; pages[to].ready?.(view); settle(view, to, true); enter?.(view, to); return; }
    state.moving = true; state.at = to; state.view = view; shut(); document.documentElement.classList.add("moving"); document.documentElement.classList.remove("scrolled"); old.inert = true; old.classList.add("fixed"); view.classList.add("fixed", "new"); old.after(view); old.scrollTop = y; scrollTo({ top: 0, behavior: "instant" }); pages[to].ready?.(view);
    try { if (calm.matches) { still?.({ old, view, from, to }); await Promise.race([view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160 }).finished, wait(300)]); } else { await ready(view); await move({ old, view, from, to, back }); } } catch (err) { console.warn("The page changed without its animation.", err); }
    old.remove(); view.classList.remove("fixed", "new"); view.removeAttribute("style"); document.documentElement.classList.remove("moving"); state.moving = false; scrollTo({ top: 0, behavior: "instant" }); settle(view, to); document.dispatchEvent(new CustomEvent("arrive", { detail: to })); if (queue) { queue = false; go(); }
  };
  // give the new page's first pictures a moment, so the transition doesn't open on empty boxes
  const ready = v => Promise.race([Promise.allSettled($$("img", v).slice(0, 6).map(i => i.decode())), wait(350)]);
  addEventListener("hashchange", go); addEventListener("scroll", () => { if (!state.moving) { track(scrollY); document.documentElement.classList.toggle("scrolled", scrollY > 60); } }, { passive: true });
  document.addEventListener("click", e => { const a = e.target.closest("a[href^='#']"); if (!a) return; if (a.hash === "#main") { e.preventDefault(); const h = $("h1", state.view); h.tabIndex = -1; h.focus(); } else if (a.hash.slice(1) === state.at) { e.preventDefault(); scrollTo({ top: 0, behavior: calm.matches ? "instant" : "smooth" }); } });
  const hot = self.claude?.hot; hot?.snapshot?.(() => ({ draft, want: [...want] })); const boot = d => { Object.assign(draft, d?.draft); if (Array.isArray(d?.want)) want = new Set(d.want.filter(model)); go(); if (!consent) ask(); }; if (hot?.ready) hot.ready(boot); else boot(hot?.data);
}
