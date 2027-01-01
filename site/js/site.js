import { FIG } from "./figures.js";
import { WORDS } from "./words.js";
import { COLOURS } from "./colours.js";
import { calm, sync, roles, ANSWER, statement } from "./access.js";
const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)], firm = window.HALCYON || {};
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

// ------------------------------------------------------------------ the four devices
const MODELS = [
  { id: "hoopoe", hue: "#f5b98b", deep: "#96300f", hollow: [2,3], name: "Hoopoe", line: "The simple one. Four numbers, three keys and three AA batteries.", price: "Price to be announced", alt: "a small device with a crest, three keys and a grey screen",
    facts: [["Split, stroke rate, distance and time,", "all on one screen you read by daylight."], ["Workouts and laps", "by distance, time or strokes, with rests."], ["About 25 hours of strokes", "saved on the device at 24 a minute. Send them to your phone over its own Wi-Fi."], ["Bluetooth heart rate", "from a strap or a watch that broadcasts it."]],
    limit: "It has no backlight, so it’s hard to read in the dark. It has no coaching.", row: ["Black and white, 128 × 64", "None", "Bluetooth", "3 AA batteries"] },
  { id: "aetos", hue: "#e98069", deep: "#5c0f06", hollow: [1,2,3], name: "Aëtos", line: "The small one with a coach in it.", price: "Planned at about £329", alt: "a compact device with a wide black window, showing a split, clamped to a rail",
    facts: [["Hal in your ear.", "Spoken cues on rate, rhythm and pace, and a review when you finish."], ["A 2.7-inch screen", "made to be read in full sun."], ["Beach sprint steering.", "Mark the buoys, then follow the arrow. It counts you into each turn."], ["Every stroke kept", "on a memory card, ready for the app’s log."]],
    limit: "Turn calls are only as good as the GPS, usually a few metres out on open water.", row: ["Black and white, 2.7 inch, 400 × 240", "Hal, by voice", "Bluetooth", "Built-in, rechargeable"] },
  { id: "proteus", hue: "#a3cdc3", deep: "#0d4746", hollow: [2,3,4], name: "Proteus", line: "The big one. It watches your stroke and tells you what to change.", price: "Planned at about £799", alt: "a large device with a wide screen, a camera above it and two side cameras, clamped to a rail",
    facts: [["A camera that reads your body.", "Hal checks legs, body, arms and layback against the stroke he wants to see."], ["A large touchscreen", "with your boat’s acceleration drawn live, stroke by stroke."], ["Hal in full.", "Coaching, race calls and answers to your questions."], ["Works with Bowseye", "to show what’s ahead of the boat."]],
    limit: "Many races restrict cameras and electronics. Check your event’s rules.", row: ["Colour touchscreen", "Hal, by voice and by camera", "To be confirmed", "Built-in, rechargeable"] },
  { id: "bowseye", hue: "#bcc6e6", deep: "#23356e", hollow: [2,3,4], name: "Bowseye", line: "It looks where you can’t.", price: "Price to be announced. Needs Proteus.", alt: "a low pod with a hooded camera window, for the bow of a boat",
    facts: [["A camera behind the bow ball", "that spots boats, people and birds up to about 24 degrees either side."], ["Warnings at 12 and 6 seconds,", "shown on Proteus and called by Hal."], ["Sticks to the foredeck", "on a soft pad shaped for your boat, with a safety tether."], ["No filming to the cloud.", "The camera works out what it sees inside the pod."]],
    limit: "It’s an aid, not a lookout. It can’t recognise logs, it can miss things, and it’s for flat, sheltered water only. Keep looking round.", row: ["Uses Proteus’s", "Hazard warnings only", "No", "USB power bank inside"] },
];

// ------------------------------------------------------------------ the colours. settings.js says which are offered
for (const m of MODELS) { const not = firm.notFor?.[m.id] || []; m.colours = COLOURS.filter(c => firm.colours?.[c.id] !== false && !not.includes(c.id)); if (!m.colours.length) m.colours = [COLOURS[0]]; m.colour = m.colours[0]; m.view = ""; }
const photo = (m, view) => `media/photos/${m.id}-${m.colour.id}${view}.webp`, alt = m => `${m.name} in ${m.colour.name.toLowerCase()}: ${m.alt}`;
const chips = (m, where) => m.colours.length < 2 ? "" : `<fieldset class="chips"><legend>Colour: <b data-tint="${m.id}">${m.colour.name}</b></legend><div>${m.colours.map(c => `<label title="${c.name}"><input type="radio" name="${where}-${m.id}" value="${c.id}" data-dye="${m.id}" aria-label="${c.name}"${c === m.colour ? " checked" : ""}><i style="--chip:${c.chip}"></i></label>`).join("")}</div></fieldset>`;
function dye(m, id) {
  const c = m.colours.find(c => c.id === id); if (!c || c === m.colour) return; m.colour = c;
  $$(`[data-dye="${m.id}"]`).forEach(r => { r.checked = r.value === id; }); $$(`[data-tint="${m.id}"]`).forEach(b => { b.textContent = c.name; }); $(`#tint-${m.id}`)?.querySelectorAll("option").forEach(o => { o.selected = o.value === id; });
  const pic = $(`#${m.id} .pic`), big = pic.firstElementChild; big.src = photo(m, m.view); big.alt = alt(m); pic.querySelectorAll("[data-view]").forEach(b => { b.firstElementChild.src = photo(m, b.dataset.view); });
  show?.dye(MODELS.indexOf(m), c); if (!show && MODELS[at] === m) $("#still").src = `media/${m.id}-${c.id}.webp`;
}
document.addEventListener("change", e => { const id = e.target.dataset?.dye; if (id) dye(MODELS.find(m => m.id === id), e.target.value); });

$("#models").innerHTML = MODELS.map(m => `<section class="band model" id="${m.id}" style="--hue:${m.hue}"><div class="pic"><img src="${photo(m, "")}" alt="${alt(m)}" loading="lazy" width="1200" height="976"><div class="views">${["", "-close"].map((v, i) => `<button type="button" data-view="${v}" aria-pressed="${!i}" aria-label="${m.name}, ${i ? "close-up" : "whole device"}"><img src="${photo(m, v)}" alt="" loading="lazy" width="1200" height="976"></button>`).join("")}</div></div><div><h2>${m.name}</h2><p class="line">${m.line}</p><ul>${m.facts.map(([a, b]) => `<li><b>${a}</b> ${b}</li>`).join("")}</ul><p class="limit">${m.limit}</p>${chips(m, "band")}<div class="acts"><a class="btn go" href="#enquire" data-want="${m.id}">Enquire</a><button class="btn" type="button" data-show="${m.id}">See it in 3D</button><span>${m.price}</span></div></div></section>`).join("");
$("#rows").innerHTML = MODELS.map(m => `<tr><th scope="row">${m.name}</th>${[...m.row, m.price.replace(/^Planned at a/, "A").replace("Price to be", "To be").replace(". Needs Proteus.", "")].map((v, i) => `<td data-l="${["Screen", "Coaching", "Heart rate", "Power", "Price"][i]}"><span>${v}</span></td>`).join("")}</tr>`).join("");
const word = (m, front) => { const { box, letters } = WORDS[m.id], pad = 26; return `<svg viewBox="${box[0] - pad} ${box[1] - pad} ${box[2] + pad * 2} ${box[3] + pad * 2}">${letters.map((d, i) => m.hollow.includes(i) === front ? `<path d="${d}"/>` : "").join("")}</svg>`; };
const layer = f => MODELS.map((m, i) => `<div data-i="${i}">${f(m)}</div>`).join(""), bits = (...k) => m => k.map(i => `<img class="f${i}" src="media/figures/${m.id}-${i}.webp" alt="">`).join("");
$("#behind").innerHTML = layer(m => word(m, false)); $("#before").innerHTML = layer(m => word(m, true)); $("#far").innerHTML = layer(bits(1, 2)); $("#near").innerHTML = layer(bits(3, 4));
$("#picks").innerHTML = MODELS.map(m => `<label for="want-${m.id}"><input type="checkbox" id="want-${m.id}" value="${m.name}"><span>${m.name}</span></label>`).join("");
$("#tints").innerHTML = MODELS.map(m => m.colours.length < 2 ? "" : `<label for="tint-${m.id}" hidden>${m.name} colour<select id="tint-${m.id}" data-dye="${m.id}">${m.colours.map(c => `<option value="${c.id}">${c.name}</option>`).join("")}</select></label>`).join("");
const sort = () => MODELS.forEach(m => { const t = $(`#tint-${m.id}`); if (t) t.parentNode.hidden = !$(`#want-${m.id}`).checked; }); $("#picks").addEventListener("change", sort); sort();

// ------------------------------------------------------------------ what this browser remembers, and only with permission
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage is off: nothing is kept */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* same */ } } };
const KEY = "halcyon-consent", PREFS = "halcyon-prefs", HALF_YEAR = 182 * 864e5;
let consent = store.get(KEY); if (!consent || !(Date.now() - consent.at < HALF_YEAR)) { consent = null; store.del(KEY); store.del(PREFS); }
const box = $("#consent"); let back = null;
const decide = prefs => { consent = { prefs, at: Date.now() }; store.set(KEY, consent); if (prefs) remember(); else store.del(PREFS); box.hidden = true; if (back?.isConnected) back.focus(); back = null; };
const remember = () => { if (consent?.prefs) store.set(PREFS, { model: MODELS[at].id }); };
function ask() {
  box.innerHTML = `<h2>Can we remember your place?</h2><p>With your permission, this site saves the model you were last looking at in your browser, so it’s there when you come back. We don’t use advertising or tracking cookies.</p><div class="acts"><button class="btn paper" type="button" data-c="yes">Allow</button><button class="btn paper" type="button" data-c="no">Don’t allow</button></div><div class="links"><button type="button" data-c="more">Choose</button><a href="#cookies">Cookie policy</a></div>`; box.hidden = false;
}
function choose() {
  box.innerHTML = `<h2 tabindex="-1">Cookie choices</h2><div class="opt" role="switch" aria-checked="true" aria-disabled="true"><span>Needed<small>Remembers the choice you make here for six months.</small></span><i class="sw"></i></div><button class="opt" type="button" role="switch" aria-checked="${!!consent?.prefs}" data-c="flip"><span>Preferences<small>Remembers the model you last looked at.</small></span><i class="sw"></i></button><div class="acts"><button class="btn paper" type="button" data-c="save">Save</button><button class="btn paper" type="button" data-c="no">Refuse all</button></div><div class="links"><a href="#cookies">Cookie policy</a></div>`; box.hidden = false; box.querySelector("h2").focus();
}
box.addEventListener("click", e => { const b = e.target.closest("[data-c]"); if (!b) return; const c = b.dataset.c; if (c === "yes") decide(true); else if (c === "no") decide(false); else if (c === "more") choose(); else if (c === "flip") b.setAttribute("aria-checked", b.getAttribute("aria-checked") !== "true"); else decide(box.querySelector("[data-c=flip]").getAttribute("aria-checked") === "true"); });
$("#choices").onclick = e => { back = e.currentTarget; choose(); };

// ------------------------------------------------------------------ the carousel
let at = Math.max(0, MODELS.findIndex(m => m.id === (consent?.prefs && store.get(PREFS)?.model))), show = null, inside = false;
function paint() {
  const m = MODELS[at]; $("#card").innerHTML = `<h2>${m.name}</h2><p class="line">${m.line}</p><p class="price">${m.price}</p>`; $("#dyes").innerHTML = chips(m, "top"); $("#ask").textContent = `Enquire about ${m.name}`; $("#ask").dataset.want = m.id; if (!show) $("#still").src = `media/${m.id}-${m.colour.id}.webp`;
  $("#top").style.setProperty("--hue", m.hue); $("#top").style.setProperty("--deep", m.deep); $$(".layer > div").forEach(d => d.classList.toggle("on", +d.dataset.i === at)); look(false);
}
const look = on => { inside = on; show?.open(on ? 1 : 0); $("#open").setAttribute("aria-pressed", on); $("#top").classList.toggle("inside", on); $("#open").textContent = on ? "Close it up" : "Look inside"; };
const go = (i, d) => { if (show) show.go(i, d); else { at = (i + 4) % 4; paint(); remember(); } };
$("#prev").onclick = () => go(at - 1, -1); $("#next").onclick = () => go(at + 1, 1); $("#open").onclick = () => look(!inside); $("#turn").onclick = () => show?.turn(); $("#tilt").onclick = () => show?.tilt();
$("#stage").addEventListener("keydown", e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); go(at + d, d); } });
$("#models").addEventListener("click", e => { const b = e.target.closest("[data-view]"); if (!b) return; const pic = b.closest(".pic"), m = MODELS.find(m => m.id === pic.parentNode.id); m.view = b.dataset.view; pic.firstElementChild.src = photo(m, m.view); pic.querySelectorAll("[data-view]").forEach(x => x.setAttribute("aria-pressed", x === b)); });
document.addEventListener("click", e => { const w = e.target.closest("[data-want]"), s = e.target.closest("[data-show]"); if (w) { $("#want-" + w.dataset.want).checked = true; sort(); } if (s) { go(MODELS.findIndex(m => m.id === s.dataset.show)); $("#top").scrollIntoView(); } });
paint();
import("./stage.js").then(({ stage }) => stage($("#stage"), MODELS.map(m => m.id), { start: at, colours: MODELS.map(m => m.colour), onchange: i => { at = i; paint(); remember(); } })).then(s => { show = s; MODELS.forEach((m, i) => s.dye(i, m.colour, true)); if (s.at !== at) s.go(at); document.body.classList.add("ready"); window.halcyonStage = s; })
  .catch(err => { console.warn("No 3D here, so the site shows pictures instead.", err); $("#open").hidden = $("#turn").hidden = $("#tilt").hidden = true; });

// ------------------------------------------------------------------ the logo: its letters run together, drop by drop, and rise as the kingfisher
{
  const svg = $(".logo svg"), ink = svg.querySelector("#ink"), blur = svg.querySelector("feGaussianBlur"), drop = svg.querySelector("circle"), bird = svg.querySelector(".b"), letters = [...svg.querySelectorAll(".l")];
  const mids = letters.map(l => { const b = l.getBBox(); return [b.x + b.width / 2, b.y + b.height / 2]; }), home = [17 - letters[0].parentNode.transform.baseVal[0].matrix.e, 13];
  const clamp = x => Math.min(1, Math.max(0, x)), ease = x => x * x * (3 - 2 * x); let shown = -1, want = 0, raf = 0;
  const draw = p => {
    letters.forEach((l, i) => { const k = ease(clamp((p - (letters.length - 1 - i) * .09) / .42)), [x, y] = mids[i], s = 1 - .72 * k; l.setAttribute("transform", `translate(${(home[0] - x) * k + x * (1 - s)} ${(home[1] - y) * k + y * (1 - s)}) scale(${s})`); l.setAttribute("opacity", p > .82 ? 0 : 1); });
    drop.setAttribute("r", (9.5 * Math.sin(Math.PI * clamp((p - .3) / .7))).toFixed(2));
    const b = ease(clamp((p - .55) / .45)); bird.setAttribute("opacity", b > 0 ? 1 : 0); bird.setAttribute("transform", `translate(${17 * (1 - b)} ${16 * (1 - b)}) scale(${b || .001})`);
    const wet = p > .004 && p < .996; if (wet) { ink.setAttribute("filter", "url(#run)"); blur.setAttribute("stdDeviation", (.25 + 1.5 * Math.sin(Math.PI * p)).toFixed(2)); } else ink.removeAttribute("filter");
    $("#bar").style.setProperty("--p", clamp(p * 1.6).toFixed(3));
  };
  const step = () => { raf = 0; shown += (want - shown) * .22; if (Math.abs(want - shown) < .003) shown = want; draw(shown); if (shown !== want) raf = requestAnimationFrame(step); };
  const read = () => { want = clamp(scrollY / 190); if (calm.matches) { want = Math.round(want); if (want !== shown) draw(shown = want); } else if (!raf && want !== shown) raf = requestAnimationFrame(step); };
  shown = want = clamp(scrollY / 190); draw(shown); addEventListener("scroll", read, { passive: true });
}

// ------------------------------------------------------------------ Hal
const SAYS = [["slide", "Longer, slower slide."], ["fade", "Don’t let it fade."], ["bank", "Every stroke’s money in the bank."], ["rushing", "Why does rushing the slide matter?", "Ask him this and he explains"]];
const ICON = { play: '<svg viewBox="0 0 24 24"><path d="M7 4.500v15l13-7.500z"/></svg>', stop: '<svg viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>' };
$("#says").innerHTML = SAYS.map(([k, t, n]) => `<li><button type="button" data-say="${k}"><i>${ICON.play}</i><span>${t}${n ? `<small>${n}</small>` : ""}</span></button></li>`).join("");
$("#answer").innerHTML = ANSWER;
let voice = null, saying = null; const quiet = () => { voice?.pause(); if (saying) saying.querySelector("i").innerHTML = ICON.play; saying = null; };
$("#says").onclick = e => { const b = e.target.closest("button"); if (!b) return; const same = b === saying; quiet(); $("#heard").textContent = ""; if (same) return; saying = b; b.querySelector("i").innerHTML = ICON.stop; voice = new Audio(`audio/${b.dataset.say}.mp3`); voice.onended = quiet; voice.play().catch(err => { if (err.name !== "AbortError") { quiet(); $("#heard").textContent = "Your browser wouldn’t play that. Try again with the sound on."; } }); };

// ------------------------------------------------------------------ the intro film and the shape-shifter
const film = $("#film"), play = $("#play"); const label = t => { play.textContent = t; play.parentNode.classList.toggle("on", !film.paused && !film.ended); };
play.onclick = () => { if (!film.paused && !film.ended) { film.pause(); return; } quiet(); film.play().catch(() => { film.controls = true; play.hidden = true; }); }; film.onplay = () => label("Pause"); film.onended = film.onpause = () => label(film.ended ? "Play it again" : "Carry on"); film.onclick = () => film.pause();
{ // captions: there are no words in the film, so these name the sounds
  const track = film.addTextTrack("captions", "English", "en"), b = $("#subs"); track.mode = "hidden"; for (const [from, to, t] of [[.5, 4.9, "[Plucked music]"], [5, 7, "[The snake hisses]"], [7.2, 9.2, "[The lion roars]"], [9.6, 11.5, "[The seal barks three times]"], [12, 16.8, "[Notes climb to a long chord]"]]) track.addCue(new VTTCue(from, to, t));
  b.onclick = () => { const on = track.mode !== "showing"; track.mode = on ? "showing" : "hidden"; b.setAttribute("aria-checked", on); b.querySelector("b").textContent = on ? "on" : "off"; };
}
{
  const order = ["proteus", "snake", "lion", "seal"], el = $("#shift"); let k = 0, busy = false;
  const put = n => { const [w, h, d] = FIG[n]; return `<path fill="currentColor" fill-rule="evenodd" transform="translate(${200 - w} ${200 - h})" d="${d}"/>`; }; el.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true">${put("proteus")}</svg>`;
  el.onclick = () => {
    if (busy) return; const a = order[k], b = order[k = (k + 1) % 4], svg = el.firstChild; if (calm.matches) { svg.innerHTML = put(b); return; }
    busy = true; svg.innerHTML = `<defs><filter id="melt" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="0"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 16 -6"/></filter></defs><g filter="url(#melt)"><g>${put(a)}</g><g opacity="0">${put(b)}</g><circle cx="125" cy="130" r="0"/></g>`;
    const bl = svg.querySelector("feGaussianBlur"), c = svg.querySelector("circle"), [x, y] = svg.querySelectorAll("g > g"), t0 = performance.now(), ease = v => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
    const step = t => { const p = Math.min(1, (t - t0) / 620); if (p === 1) { svg.innerHTML = put(b); busy = false; return; } const s = Math.max(0, Math.sin(Math.PI * p)); bl.setAttribute("stdDeviation", s * 9 + .3); c.setAttribute("r", s * 46); x.setAttribute("opacity", 1 - ease((p - .2) / .55)); y.setAttribute("opacity", ease((p - .25) / .55)); requestAnimationFrame(step); }; requestAnimationFrame(step);
  };
}

// ------------------------------------------------------------------ the enquiry
$("#form").onsubmit = e => {
  e.preventDefault(); const out = $("#sent"), who = $("#who"), mail = $("#mail"), want = $$("#picks :checked").map(x => { const m = MODELS.find(m => m.name === x.value); return m.colours.length < 2 ? m.name : `${m.name} in ${m.colour.name.toLowerCase()}`; }), bad = [];
  for (const [f, ok] of [[who, who.value.trim()], [mail, /^\S+@\S+\.\S+$/.test(mail.value.trim())]]) { f.setAttribute("aria-invalid", !ok); f.removeAttribute("aria-describedby"); if (!ok) bad.push(f); } bad[0]?.setAttribute("aria-describedby", "sent");
  if (!want.length || bad.length) { out.textContent = !want.length ? "Pick at least one model." : bad.includes(who) ? "Add your name, so we know who’s asking." : "Check your email address, so we can reply."; (bad[0] || $("#picks input")).focus(); return; }
  const text = `Models: ${want.join(", ")}\nName: ${who.value.trim()}\nEmail: ${mail.value.trim()}${$("#more").value.trim() ? `\n\n${$("#more").value.trim()}` : ""}`;
  out.innerHTML = firm.email ? `<p>Here’s your enquiry. It isn’t sent until you email it to <b>${esc(firm.email)}</b>.</p><pre></pre><div class="acts"><a class="btn paper" href="mailto:${encodeURIComponent(firm.email)}?subject=${encodeURIComponent("Enquiry: " + want.join(", "))}&body=${encodeURIComponent(text)}">Open in email</a><button class="btn" type="button">Copy it</button></div>`
    : `<p>Here’s your enquiry. <b>It hasn’t been sent</b>, because our inbox isn’t open yet. Copy it to keep it.</p><pre></pre><button class="btn paper" type="button">Copy it</button>`;
  out.querySelector("pre").textContent = text; const b = out.querySelector("button"); b.onclick = () => navigator.clipboard.writeText(text).then(() => { b.textContent = "Copied"; }, () => { b.textContent = "Select the text to copy it"; });
};

// ------------------------------------------------------------------ the policies
const fill = (v, what) => v ? esc(v) : `<span class="blank">${what}, to be added before launch</span>`;
const LEGAL = {
  privacy: ["Privacy policy", () => `<p>This site is built to know as little about you as it can. It has no accounts, no advertising and no visitor tracking.</p>
<h2>Who is responsible</h2><p>Halcyon is run by ${fill(firm.company, "Legal name")}. Write to ${fill(firm.address, "Postal address")} or email ${fill(firm.email, "Contact email")}. For the purposes of UK data protection law, we are the controller of the information described here.</p>
<h2>What we collect, and why</h2><ul><li><b>Your enquiry.</b> If you send us one, we get your name, your email address, the models and colours you picked and anything you add. We use it to reply. The law lets us do this because you asked us to take steps before a possible purchase, and because we have a legitimate interest in answering.</li><li><b>Your preferences.</b> If you allow it, your browser remembers which model you last looked at. It stays on your device and is never sent to us. This rests on your consent.</li><li><b>Connection records.</b> The company that hosts the site may briefly log your IP address, browser and the pages you asked for, to keep the service running and safe. This rests on a legitimate interest in security.</li></ul><p>Filling in the form sends nothing by itself. Your details reach us only when you email them.</p>
<h2>Who sees it</h2><p>We don’t sell your information or share it for marketing. Our email and hosting companies handle it for us. If one of them stores it outside the UK, it must be protected by safeguards that UK law accepts.</p>
<h2>How long we keep it</h2><p>We keep enquiries for up to 24 months after our last message to each other, then delete them. Preferences are removed from your browser after six months, the next time you visit, or as soon as you refuse them.</p>
<h2>The app and the devices</h2><p>The Proteus app and the devices are separate from this site. The app keeps your sessions, location and any video on your phone, and works out your stroke there. When you view the course map, the app requests map pictures from OpenStreetMap, which can see your IP address and the area you asked for.</p>
<h2>Your rights</h2><p>You can ask us for a copy of your information, or ask us to correct it, delete it, limit how we use it or pass it on. You can object to our use of it, and withdraw consent at any time. We’ll answer within one month, and it’s free.</p><p>If you’re unhappy with our answer, you can complain to the Information Commissioner’s Office at <a href="https://ico.org.uk/make-a-complaint/">ico.org.uk/make-a-complaint</a>.</p>
<h2>Children</h2><p>The site isn’t aimed at children under 13. If you’re under 18, ask a parent or your club before you send an enquiry.</p>
<h2>Changes</h2><p>If we change this policy, we’ll update it here and change the date. If a change needs your consent, we’ll ask first.</p>`],
  cookies: ["Cookie policy", () => `<p>This site doesn’t set any cookies of its own. It can save two small notes in your browser’s local storage, which the law treats in the same way. Nothing is shared with advertisers or used to follow you.</p>
<table class="stack"><thead><tr><th>Name</th><th>What it does</th><th>Needs your permission?</th><th>Lasts</th></tr></thead><tbody><tr><th scope="row">${KEY}</th><td data-l="Does"><span>Remembers the choice you made about cookies</span></td><td data-l="Permission"><span>No, it’s needed to respect your choice</span></td><td data-l="Lasts"><span>Six months</span></td></tr><tr><th scope="row">${PREFS}</th><td data-l="Does"><span>Remembers the model you last looked at</span></td><td data-l="Permission"><span>Yes. It’s off until you allow it</span></td><td data-l="Lasts"><span>Six months, or until you refuse</span></td></tr></tbody></table>
<h2>Change your mind</h2><p>You can change your choice whenever you like. Refusing doesn’t switch off any part of the site.</p><p><button class="btn go" type="button" id="again">Cookie choices</button></p>
<h2>Other companies</h2><p>The site’s lettering, 3D models, sound and film all come from the site itself, so no other company is contacted to show them. The service that hosts the site may set cookies it needs for security. Sites we link to have their own policies.</p>
<h2>In your browser</h2><p>You can also clear or block local storage and cookies in your browser’s privacy settings. The site still works.</p><p>For more about how we handle information, see the <a href="#privacy">privacy policy</a>.</p>`],
  accessibility: ["Accessibility statement", () => statement({ firm, fill,
    can: ["<b>Turn the 3D device without dragging it.</b> The buttons beside it turn it and tilt it. The arrow keys change the model.", "<b>Skip the 3D.</b> Each device also has photographs and a written description further down the page."],
    gaps: ["<b>The intro film</b> has captions but no spoken description. What happens in it is written beside it.", "<b>Look inside</b> is only a picture. We haven’t written a description of the parts it shows."] })],
};
let from = 0; const land = el => { el.tabIndex = -1; el.focus({ preventScroll: true }); };   // tells a screen reader where it now is
function route() {
  const k = location.hash.slice(1), page = LEGAL[k], el = $("#legal"), was = !el.hidden, skip = $("a.skip"); skip.hash = page ? "legal" : "models"; skip.textContent = page ? "Skip to the page" : "Skip to the models";
  if (page) { if (!was) from = scrollY; $("#home").hidden = true; el.hidden = false; el.innerHTML = `<a href="#top">Back to the devices</a><h1>${page[0]}</h1><p>${k === "accessibility" ? `Last checked ${esc(firm.checked || "")}` : `Last updated ${esc(firm.updated || "")}`}</p>${page[1]().replace(/^<p>/, '<p style="margin-top:24px">')}`; document.title = `${page[0]}, Halcyon`; sync(el); roles(el); const a = $("#again"); if (a) a.onclick = () => { back = a; choose(); }; scrollTo({ top: 0, behavior: "instant" }); land(el.querySelector("h1")); }
  else if (was) { el.hidden = true; $("#home").hidden = false; document.title = "Halcyon rowing devices"; const t = k && document.getElementById(k); if (t) t.scrollIntoView({ behavior: "instant" }); else scrollTo({ top: from, behavior: "instant" }); land(t || $("#top")); }
}
$("a.skip").onclick = e => { if (!$("#legal").hidden) { e.preventDefault(); land($("#legal h1")); } };
addEventListener("hashchange", route); route(); sync(); roles(); if (!consent) ask();
