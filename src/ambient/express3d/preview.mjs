// node src/ambient/express3d/preview.mjs (from desktop)
import { build } from "vite";
import { fileURLToPath } from "node:url";
import { mkdirSync, writeFileSync } from "node:fs";
const dir = fileURLToPath(new URL(".", import.meta.url));
const out = "dist/express3d";
const result = await build({
  configFile: false,
  build: {
    write: false,
    lib: { entry: dir + "preview.ts", formats: ["iife"], name: "ExpressStudy" },
    assetsInlineLimit: Infinity,
  },
});
const code = (Array.isArray(result) ? result[0] : result).output.find((part) => part.type === "chunk").code;
mkdirSync(out, { recursive: true });
writeFileSync(
  out + "/Live.html",
  `<!doctype html><html lang=en><meta charset=utf-8>
<meta name=viewport content="width=device-width, initial-scale=1"><title>Steam Express • Lumen</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#151316;color:#e9ded1;font:15px system-ui;display:grid;min-height:100vh;place-content:center}
main{width:min(100vw,1240px);padding:12px 18px}header,footer{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
header{margin-bottom:12px}h1{font:normal 26px Georgia;margin:0 auto 0 0}canvas{width:100%;height:auto;max-height:calc(100vh - 135px);object-fit:contain;display:block;cursor:grab;touch-action:none}
button,select{background:#2c2522;color:inherit;font:inherit;padding:8px 13px;border:1px solid #5b4a3b;border-radius:7px;cursor:pointer}
button:hover{background:#49382a}footer{margin-top:12px;color:#bfae9a}output{margin-left:auto;color:#ffc579}
</style><main><header><h1>Steam Express</h1>
<select aria-label="Weather" id="weather"><option>Afternoon</option><option>Night</option><option>Rain</option><option>Snow</option></select>
<button id="lamp">Switch lamp</button><button id="ruffle">Ruffle hair</button><button id="pause">Pause</button></header>
<canvas width=1262 height=941></canvas><footer>Drag to shift the view. Tap her hair three times to see the reaction.<output></output></footer></main>
<script>${code}</script></html>`,
);

if (process.argv.includes("--proof")) {
  const { execFileSync } = await import("node:child_process");
  const { resolve } = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const result = execFileSync(
    process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
    [
      "--headless",
      "--no-first-run",
      "--disable-background-networking",
      "--user-data-dir=" + resolve(out, "profile"),
      "--virtual-time-budget=4000",
      "--dump-dom",
      pathToFileURL(resolve(out, "Live.html")).href + "#proof",
    ],
    { encoding: "utf8", maxBuffer: 50000000, timeout: 90000, stdio: ["ignore", "pipe", "ignore"] },
  );
  const images = result.split("<body>")[1].split("</body>")[0].split("|");
  if (images.length !== 6 || !images.every((p) => p.startsWith("data:image/png;base64,")))
    throw Error(result.slice(-450));
  images.forEach((p, i) => writeFileSync(resolve(out, i + ".png"), Buffer.from(p.split(",")[1], "base64")));
}
