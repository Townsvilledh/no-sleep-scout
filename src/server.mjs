import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runScout, lastRun, loadProfile } from "./scout.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = process.env.PORT || 8080;
let running = false;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const json = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
  try {
    if (url.pathname === "/api/state") return json(200, { profile: await loadProfile(), run: await lastRun(), running });
    if (url.pathname === "/api/run" && req.method === "POST") {
      if (running) return json(409, { error: "A scout run is already in progress" });
      running = true;
      try { return json(200, await runScout()); }
      finally { running = false; }
    }
    if (url.pathname.startsWith("/briefs/")) {
      const name = path.basename(url.pathname);
      const md = await readFile(path.join(root, "briefs", name), "utf8").catch(() => null);
      if (!md) { res.writeHead(404); return res.end("brief not found"); }
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      return res.end(md);
    }
    const html = await readFile(path.join(root, "public", "index.html"), "utf8");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(html);
  } catch (e) {
    json(500, { error: e.message });
  }
});
server.listen(port, () => console.log(`No-Sleep Scout awake on :${port}`));
