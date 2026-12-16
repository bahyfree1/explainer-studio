import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { buildProject } from "./build.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = process.env.EXPLAINER_ENGINE || "/engine";
const PORT = Number(process.env.PORT || 7860);
const DATA = process.env.STUDIO_DATA || path.join(__dirname, "..", "data");
const UI = path.join(__dirname, "ui");
const BRAND = process.env.STUDIO_BRAND || "Star Kids Studio";
const MAX_SECONDS = Number(process.env.MAX_SECONDS || 90);

fs.mkdirSync(DATA, { recursive: true });

/* ---------- styles ---------- */
function loadStyles() {
  const dir = path.join(ENGINE, "styles");
  const out = [];
  for (const id of fs.readdirSync(dir)) {
    const f = path.join(dir, id, "style.json");
    if (!fs.existsSync(f)) continue;
    try {
      const s = JSON.parse(fs.readFileSync(f, "utf-8"));
      const card = path.join(ENGINE, "docs/cards", `${id}.webp`);
      out.push({
        id,
        titleEn: s.titleEn || id,
        titleZh: s.titleZh || "",
        taglineEn: s.taglineEn || "",
        taglineZh: s.taglineZh || "",
        station: s.station || "",
        stationTitleEn: s.stationTitleEn || "",
        palette: s.palette || [],
        bgm: s.bgm || "minimal_pad",
        order: s.order ?? 999,
        thumb: fs.existsSync(card) ? `/thumbs/${id}.webp` : null,
        benchmark: s.benchmarkChannel ? s.benchmarkChannel.name : "",
      });
    } catch (e) { /* skip broken */ }
  }
  out.sort((a, b) => a.order - b.order);
  return out;
}
const STYLES = loadStyles();
const STYLE_BY_ID = new Map(STYLES.map((s) => [s.id, s]));

/* ---------- jobs ---------- */
const jobs = new Map();
const queue = [];
let running = false;

function publicJob(j) {
  return {
    id: j.id, status: j.status, stage: j.stage, elapsed: Math.round((Date.now() - j.createdAt) / 1000),
    videoUrl: j.status === "done" ? `/video/${j.id}.mp4` : null,
    duration: j.duration || null, aspect: j.aspect, lang: j.lang, styleId: j.styleId,
    topic: j.topic, error: j.error || null, queue: j.status === "queued" ? queue.indexOf(j) : 0,
    position: j.position || null,
  };
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    p.stdout.on("data", (d) => { if (opts.log) opts.log(d.toString()); });
    p.stderr.on("data", (d) => { err += d.toString(); if (err.length > 8000) err = err.slice(-8000); });
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}: ${err.slice(-1200)}`))));
  });
}

async function processJob(job) {
  job.status = "running";
  const jobDir = path.join(DATA, "jobs", job.id);
  fs.mkdirSync(jobDir, { recursive: true });
  try {
    job.stage = "script";
    const built = await buildProject({
      jobDir, style: job.style, topic: job.topic, script: job.script, aspect: job.aspect, lang: job.lang, brand: BRAND,
    });
    job.duration = built.duration;
    if (built.duration > MAX_SECONDS) throw new Error(`too long (${built.duration}s > ${MAX_SECONDS}s)`);

    job.stage = "audio";
    const mix = path.join(jobDir, "mix.wav");
    const eventsFile = path.join(jobDir, "events.json");
    fs.writeFileSync(eventsFile, JSON.stringify(built.cfg.events || []));
    await run("python3", [
      path.join(ENGINE, "core/audio/mix_master.py"),
      "--duration", String(built.duration),
      "--bgm", built.cfg.bgm,
      "--events-json", eventsFile,
      "--voice", built.wav,
      "--out", mix,
    ]);

    job.stage = "render";
    const out = path.join(jobDir, `${job.id}.mp4`);
    await run("node", [
      path.join(ENGINE, "core/render/render-video.mjs"),
      built.projectDir,
      "--aspect", job.aspect,
      "--fps", "30",
      "--duration", String(built.duration),
      "--out", out,
      "--audio", mix,
    ]);

    job.status = "done";
    job.stage = "done";
    job.videoPath = out;
  } catch (e) {
    job.status = "error";
    job.error = String(e.message || e).slice(0, 600);
  }
}

async function worker() {
  if (running) return;
  running = true;
  while (queue.length) {
    const job = queue.shift();
    await processJob(job);
  }
  running = false;
}
setInterval(worker, 500);

/* ---------- http ---------- */
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml" };

function sendFile(res, file, req) {
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end("not found"); }
  const stat = fs.statSync(file);
  const type = MIME[path.extname(file)] || "application/octet-stream";
  const range = req.headers.range;
  if (range && type === "video/mp4") {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    const start = m && m[1] ? parseInt(m[1], 10) : 0;
    const end = m && m[2] ? parseInt(m[2], 10) : stat.size - 1;
    res.writeHead(206, {
      "Content-Type": type, "Accept-Ranges": "bytes",
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Content-Length": end - start + 1,
    });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Cache-Control": type.startsWith("image") ? "public, max-age=86400" : "no-cache" });
  fs.createReadStream(file).pipe(res);
}

function json(res, obj, code = 200) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const p = url.pathname;

  if (p === "/health") return json(res, { ok: true, styles: STYLES.length, jobs: jobs.size, queued: queue.length, brand: BRAND });

  if (p === "/api/styles") {
    return json(res, STYLES.map(({ palette, bgm, ...rest }) => rest));
  }

  if (p.startsWith("/thumbs/")) {
    const id = p.slice(8).replace(/\.webp$/, "").replace(/[^a-z0-9-]/gi, "");
    return sendFile(res, path.join(ENGINE, "docs/cards", `${id}.webp`), req);
  }

  if (p === "/api/render" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 20000) req.destroy(); });
    req.on("end", () => {
      let input;
      try { input = JSON.parse(body || "{}"); } catch { return json(res, { error: "bad json" }, 400); }
      const style = STYLE_BY_ID.get(input.styleId);
      if (!style) return json(res, { error: "unknown style" }, 400);
      const topic = String(input.topic || "").trim().slice(0, 300);
      const script = String(input.script || "").trim().slice(0, 1200);
      if (!topic) return json(res, { error: "topic required" }, 400);
      const aspect = input.aspect === "16:9" ? "16:9" : "9:16";
      const lang = input.lang === "en" ? "en" : "ar";
      const job = {
        id: randomUUID().slice(0, 8), style, topic, script, aspect, lang,
        status: "queued", stage: "queued", createdAt: Date.now(),
      };
      jobs.set(job.id, job);
      queue.push(job);
      json(res, { jobId: job.id, queue: queue.length - 1 });
    });
    return;
  }

  if (p.startsWith("/api/job/")) {
    const job = jobs.get(p.slice(9));
    return job ? json(res, publicJob(job)) : json(res, { error: "no job" }, 404);
  }

  if (p.startsWith("/video/")) {
    const id = p.slice(7).replace(/\.mp4$/, "");
    const job = jobs.get(id);
    if (!job || !job.videoPath) { res.writeHead(404); return res.end("not ready"); }
    return sendFile(res, job.videoPath, req);
  }

  const file = p === "/" ? path.join(UI, "index.html") : path.join(UI, p.replace(/^\/+/, ""));
  if (!file.startsWith(UI)) { res.writeHead(403); return res.end(); }
  return sendFile(res, file, req);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`explainer studio on :${PORT} — ${STYLES.length} styles, engine ${ENGINE}`);
});

/* cleanup */
setInterval(() => {
  const cutoff = Date.now() - 3 * 3600 * 1000;
  for (const [id, j] of jobs) {
    if (j.createdAt < cutoff && j.status !== "running") {
      jobs.delete(id);
      fs.rm(path.join(DATA, "jobs", id), { recursive: true, force: true }, () => {});
    }
  }
}, 30 * 60 * 1000);
