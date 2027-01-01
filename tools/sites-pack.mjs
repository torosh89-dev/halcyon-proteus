// node tools/sites-pack.mjs [folder] : makes each of the seven sites in sites/ into a folder of its own, ready to upload anywhere.
// A packed site holds only what it uses. Without a folder name, they go in dist/sites/.
import { readFileSync as read, writeFileSync as write, readdirSync as list, mkdirSync, cpSync, rmSync, existsSync } from "node:fs"; import { fileURLToPath } from "node:url"; import { dirname, join, resolve } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url)), at = (...p) => join(root, ...p), out = resolve(process.argv[2] || at("dist/sites"));
export const SITES = list(at("sites")).filter(d => /^\d-/.test(d)).sort();
const put = (to, text) => { mkdirSync(dirname(to), { recursive: true }); write(to, text); }, copy = (from, to) => { mkdirSync(dirname(to), { recursive: true }); cpSync(from, to); };
const local = t => t.replaceAll("../../site/settings.js", "settings.js").replaceAll("../../site/js/figures.js", "./shared/figures.js").replaceAll('"../shared/', '"./shared/').replaceAll("url(../shared/", "url(shared/");
for (const s of SITES) {
  const to = join(out, s), code = list(at("sites", s)).map(f => [f, read(at("sites", s, f), "utf8")]), all = code.map(c => c[1]).join("\n"); rmSync(to, { recursive: true, force: true });
  for (const [f, t] of code) put(join(to, f), local(t));
  put(join(to, "shared/core.js"), read(at("sites/shared/core.js"), "utf8").replaceAll("../../site/js/colours.js", "./colours.js").replaceAll("../../site/js/access.js", "./access.js").replaceAll('"../../site/media/"', '"../media/"').replaceAll('"../../site/audio/"', '"../audio/"'));
  for (const f of ["base.css", "mark.js"]) copy(at("sites/shared", f), join(to, "shared", f));
  for (const f of ["colours.js", "access.js"]) copy(at("site/js", f), join(to, "shared", f)); copy(at("site/settings.js"), join(to, "settings.js")); cpSync(at("site/audio"), join(to, "audio"), { recursive: true });
  if (all.includes("figures.js")) copy(at("site/js/figures.js"), join(to, "shared/figures.js"));
  for (const f of list(at("sites/shared/fonts"))) if (f.endsWith(".txt") || all.includes("fonts/" + f)) copy(at("sites/shared/fonts", f), join(to, "shared/fonts", f));
  for (const f of list(at("sites/shared/img"))) { const kind = f.split("-")[0]; if (kind === "cut" ? /"cut"|cut-\$/.test(all) : new RegExp(`[\`"]${kind}-(\\$|[a-z]+\\.webp|[a-z]+-close)`).test(all) && (!f.includes("-close") || all.includes(f))) copy(at("sites/shared/img", f), join(to, "shared/img", f)); }
  // pic(m) is the whole device, pic(m, "close") a close-up. Any other way of asking could mean either.
  const asked = [...all.matchAll(/\b(?:pic|gl)\([\w.[\]]+(?:, ([^)]*))?/g)].map(m => m[1]?.match(/^"(\w+)"/)?.[1] ?? (m[1] ? "any" : "photo")), wants = k => asked.includes(k) || asked.includes("any") || all.includes("photos/");
  for (const f of list(at("site/media/photos"))) if (wants(f.includes("-close") ? "close" : "photo")) copy(at("site/media/photos", f), join(to, "media/photos", f));
  if (all.includes("figures/")) for (const f of list(at("site/media/figures"))) { const [m, n] = f.split(/[-.]/); if (all.includes(`figures/${m}-${n}`) || all.includes(`fig("${m}", ${n})`)) copy(at("site/media/figures", f), join(to, "media/figures", f)); }
}
console.log(`${SITES.length} sites packed in ${out}`);
