// node tools/serve.mjs : local preview at http://localhost:5190
import { createServer } from "node:http"; import { readFile } from "node:fs/promises"; import { fileURLToPath } from "node:url"; import { join, normalize, extname, sep } from "node:path";
const root = fileURLToPath(new URL("..", import.meta.url)), T = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".wasm": "application/wasm", ".png": "image/png", ".mp4": "video/mp4", ".webp": "image/webp", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" };
createServer(async (q, s) => {
  try { let p = decodeURIComponent(new URL(q.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html"; const f = normalize(join(root, p)); if (!f.startsWith(normalize(root + sep).replace(/[\\/]+$/, sep))) throw 0;
    const b = await readFile(f), r = q.headers.range?.match(/bytes=(\d+)-(\d*)/); if (r) { const e = Math.min(r[2] ? +r[2] : b.length - 1, b.length - 1); return void s.writeHead(206, { "content-type": T[extname(f)] ?? "application/octet-stream", "accept-ranges": "bytes", "content-range": `bytes ${r[1]}-${e}/${b.length}` }).end(b.subarray(+r[1], e + 1)); }
    s.writeHead(200, { "content-type": T[extname(f)] ?? "application/octet-stream", "cache-control": "no-store" }).end(b); } catch { s.writeHead(404).end("Not found"); }
}).listen(5190, "127.0.0.1", () => console.log("http://localhost:5190"));
