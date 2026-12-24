// npm run build : run after any change. Gives the offline cache a new version so phones update, then fills dist/
import { readFileSync, writeFileSync } from "node:fs"; import { createHash } from "node:crypto";
const sw = new URL("../sw.js", import.meta.url), src = readFileSync(sw, "utf8"), files = JSON.parse(src.match(/const FILES = (\[.*?\]);/s)[1]).filter(f => f !== "./"), h = createHash("sha256");
for (const f of files) h.update(readFileSync(new URL(`../${f}`, import.meta.url)));
writeFileSync(sw, src.replace(/const V = ".*?"/, `const V = "proteus-${h.digest("hex").slice(0, 10)}"`)); 
// Copy just the app into dist/, ready to upload.
import { cpSync, rmSync, mkdirSync } from "node:fs"; import { fileURLToPath } from "node:url"; import { dirname, join } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url)), dist = join(root, "dist"); rmSync(dist, { recursive: true, force: true });
for (const f of [...files, "sw.js"]) { mkdirSync(dirname(join(dist, f)), { recursive: true }); cpSync(join(root, f), join(dist, f)); }
console.log("dist/ is ready to upload");
