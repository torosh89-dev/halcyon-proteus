// Takes the still pictures of each device for the website: npm start, then node tools/site-shots.mjs (needs Playwright and cwebp or ffmpeg).
import { createRequire } from "node:module"; import { writeFileSync, rmSync } from "node:fs"; import { execFileSync } from "node:child_process";
import { COLOURS } from "../site/js/colours.js";
const { chromium } = createRequire("/")("playwright"), b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader"] }), p = await b.newPage({ viewport: { width: 1120, height: 1000 } });
p.on("pageerror", e => console.log("page:", e.message)); await p.goto("http://localhost:5190/site/"); await p.addStyleTag({ content: "#stage{position:fixed!important;inset:0!important;width:1120px!important;height:1000px!important;max-height:none!important;margin:0!important}" });
await p.waitForFunction(() => window.halcyonStage, null, { timeout: 120000 }); await p.waitForTimeout(500);
for (const [i, n, yaw] of [[0, "hoopoe", -.1], [1, "aetos", .05], [2, "proteus", .1], [3, "bowseye", -.2]]) for (const c of COLOURS) { const d = await p.evaluate(([i, y, c]) => { window.halcyonStage.dye(i, c, true); return window.halcyonStage.still(i, y); }, [i, yaw, c]); writeFileSync(`/tmp/${n}.png`, Buffer.from(d.split(",")[1], "base64")); execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", `/tmp/${n}.png`, "-c:v", "libwebp", "-q:v", "86", `site/media/${n}-${c.id}.webp`]); rmSync(`/tmp/${n}.png`); }
await b.close();
