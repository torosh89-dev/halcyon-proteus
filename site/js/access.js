// What makes the sites usable by everyone: the movement switch, the written versions of the sounds, and the accessibility statement.
// The main site and the seven designs in sites/ all use this file, so their statements can't drift apart.
// The statement has to stay true. Check the site again when it changes, then move the date `checked` in settings.js.

// ------------------------------------------------------------------ movement: follows the device's own setting until someone uses the switch
const asked = matchMedia("(prefers-reduced-motion: reduce)"); let off = asked.matches;
/** calm.matches is true when nothing should move. A "calm" event on the document says it changed. */
export const calm = { get matches() { return off; } };
/** Show the current state on every switch inside `root`. */
export const sync = (root = document) => root.querySelectorAll("[data-move]").forEach(b => { b.setAttribute("aria-checked", !off); const t = b.querySelector("b"); if (t) t.textContent = off ? "off" : "on"; });
export const mover = (cls = "") => `<button type="button" role="switch" data-move${cls ? ` class="${cls}"` : ""} aria-checked="${!off}"><span>Movement: <b aria-hidden="true">${off ? "off" : "on"}</b></span></button>`;
const set = v => { off = v; document.documentElement.classList.toggle("still", off); sync(); document.dispatchEvent(new CustomEvent("calm")); };
document.addEventListener("click", e => { if (e.target.closest("[data-move]")) set(!off); }); asked.addEventListener("change", () => set(asked.matches)); set(off);

// On a phone the tables are laid out as cards, which can make a browser forget they are tables. This reminds it.
export const roles = (root = document) => root.querySelectorAll("table.stack").forEach(t => { const say = (q, r) => t.querySelectorAll(q).forEach(e => e.setAttribute("role", r)); t.setAttribute("role", "table"); say("thead,tbody", "rowgroup"); say("tr", "row"); say("thead th", "columnheader"); say("tbody th", "rowheader"); say("td", "cell"); });

// ------------------------------------------------------------------ the sounds, written down. Word for word what is in site/audio/rushing.mp3
export const ANSWER = `<details class="told"><summary>Read his answer</summary><p>“Your body weight moving toward the stern carries the boat along on the recovery. Rushing in throws that weight at the footplate, so the boat checks hard at the catch and loses speed. The fix: hands away quickly, then let the seat follow slowly, easing into the catch.”</p></details>`;

// ------------------------------------------------------------------ the statement
/** fill(value, what it is) writes a detail or marks it as missing. can and gaps are list items that are true of one site only. */
export const statement = ({ firm, fill, can = [], gaps = [] }) => `<p>We want everyone to be able to use this site, whether you look at it, listen to it, make it bigger, or get around by keyboard or voice. This statement covers the website. It doesn’t cover the Proteus app or the devices.</p>
<h2>How accessible the site is</h2><p>We aim for level AA of the <a href="https://www.w3.org/TR/WCAG22/">Web Content Accessibility Guidelines 2.2</a>. The site <b>partly meets</b> them. We’ve fixed the faults our own checks found, but some things are unfinished or untested. They’re listed below.</p>
<h2>What you can do</h2><ul><li><b>Stop the movement.</b> Use this switch, or the same one at the foot of every page. Anything that keeps moving stands still, and big animations are skipped. It lasts until you close or reload the site. If your device is set to reduce motion, the site starts with movement off.<br>${mover("btn")}</li>
<li><b>Use only a keyboard.</b> Tab reaches every link and button, and shows where you are. The first link skips to the main part of the page.</li>
<li><b>Make it bigger.</b> You can zoom to 400% and the page rearranges itself, so you don’t have to scroll sideways.</li>
<li><b>Read what Hal says.</b> The words of each recording are written beside it. No sound plays until you ask for it.</li>
<li><b>Choose colours by name.</b> The name of the colour you’ve picked is always written next to the choices.</li>${can.map(t => `<li>${t}</li>`).join("")}</ul>
<h2>What isn’t good enough yet</h2><ul><li><b>Screen readers.</b> We’ve built the pages to work with them, but we haven’t tried them with one.</li><li><b>Disabled people haven’t tested the site.</b> We may have missed things they’d notice straight away.</li><li><b>Other browsers and real phones.</b> We’ve only checked in Chrome on a computer, in windows the size of a phone and a desktop screen.</li>${gaps.map(t => `<li>${t}</li>`).join("")}</ul>
<h2>How we checked</h2><p>We checked the site ourselves on ${fill(firm.checked, "Date")}. We ran an automatic checker, axe-core, on every page at phone and desktop sizes. We then checked keyboard use, zoom, text spacing, contrast, high-contrast colours and the movement switch. Nobody outside Halcyon has checked it.</p>
<h2>Tell us about a problem</h2><p>Email ${fill(firm.email, "Contact email")} or write to ${fill(firm.address, "Postal address")}. Tell us which page you were on, what went wrong and what you use to browse. If you need anything from this site in another form, such as large print or plain text, ask us for that too.</p>
<h2>If you’re not happy with our answer</h2><p>In England, Scotland and Wales, the <a href="https://www.gov.uk/equality-advisory-support-service">Equality Advisory and Support Service</a> can advise you. In Northern Ireland, contact the <a href="https://www.equalityni.org/">Equality Commission for Northern Ireland</a>.</p>`;
