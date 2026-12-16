/**
 * GitHub Actions job runner.
 * Pulls pending render requests from the public queue topic, renders each one
 * with the explainer-video engine, and writes out/<id>.mp4 for the outputs branch.
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { buildProject } from "../app/build.mjs";

const TOPIC = process.env.QUEUE_TOPIC || "starkids-studio-jobs-v1";
const OUT = path.join(process.cwd(), "out");
const ENGINE = process.env.EXPLAINER_ENGINE || "/engine";
const MAX_JOBS = Number(process.env.MAX_JOBS || 3);
const MAX_SECONDS = Number(process.env.MAX_SECONDS || 90);
const LOOKBACK = "12h";

fs.mkdirSync(OUT, { recursive: true });

const STYLES = (() => {
  const dir = path.join(ENGINE, "styles");
  const map = new Map();
  for (const id of fs.readdirSync(dir)) {
    const f = path.join(dir, id, "style.json");
    if (!fs.existsSync(f)) continue;
    try { map.set(id, JSON.parse(fs.readFileSync(f, "utf-8"))); } catch {}
  }
  return map;
})();

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], ...opts });
    let err = "";
    p.stdout.on("data", () => {});
    p.stderr.on("data", (d) => { err += d.toString(); if (err.length > 4000) err = err.slice(-4000); });
    p.on("error", reject);
    p.on("close", (c) => (c === 0 ? resolve() : reject(new Error(`${cmd} ${c}: ${err.slice(-800)}`))));
  });
}

async function fetchJobs() {
  const url = `https://ntfy.sh/${TOPIC}/json?poll=1&since=${LOOKBACK}`;
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`queue ${res.status}`);
  const text = await res.text();
  const jobs = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const msg = JSON.parse(line);
      if (!msg.message) continue;
      const job = JSON.parse(msg.message);
      if (!job || !job.id || !job.styleId || !job.topic) continue;
      jobs.push({ ...job, queuedAt: msg.time || 0 });
    } catch {}
  }
  // newest last; keep the most recent requests only
  return jobs.slice(-MAX_JOBS * 3);
}

async function renderOne(job) {
  const style = STYLES.get(job.styleId);
  if (!style) throw new Error("unknown style " + job.styleId);
  const jobDir = path.join(OUT, job.id);
  fs.mkdirSync(jobDir, { recursive: true });
  const built = await buildProject({
    jobDir,
    style,
    topic: String(job.topic).slice(0, 300),
    script: String(job.script || "").slice(0, 1200),
    aspect: job.aspect === "16:9" ? "16:9" : "9:16",
    lang: job.lang === "en" ? "en" : "ar",
    brand: process.env.STUDIO_BRAND || "Star Kids Studio",
  });
  if (built.duration > MAX_SECONDS) throw new Error("too long: " + built.duration);
  const mix = path.join(jobDir, "mix.wav");
  const events = path.join(jobDir, "events.json");
  fs.writeFileSync(events, JSON.stringify(built.cfg.events || []));
  await run("python3", [path.join(ENGINE, "core/audio/mix_master.py"),
    "--duration", String(built.duration), "--bgm", built.cfg.bgm,
    "--events-json", events, "--voice", built.wav, "--out", mix]);
  const out = path.join(OUT, `${job.id}.mp4`);
  await run("node", [path.join(ENGINE, "core/render/render-video.mjs"), built.projectDir,
    "--aspect", job.aspect === "16:9" ? "16:9" : "9:16", "--fps", "30",
    "--duration", String(built.duration), "--out", out, "--audio", mix]);
  fs.writeFileSync(path.join(OUT, `${job.id}.json`), JSON.stringify({
    id: job.id, styleId: job.styleId, duration: built.duration, aspect: job.aspect,
    lang: job.lang, title: job.topic, doneAt: new Date().toISOString(),
  }, null, 1));
  fs.rmSync(jobDir, { recursive: true, force: true });
  return out;
}

const jobs = await fetchJobs();
let done = 0;
for (const job of jobs) {
  if (done >= MAX_JOBS) break;
  if (fs.existsSync(path.join(OUT, `${job.id}.mp4`))) continue;
  try {
    console.log("render", job.id, job.styleId, job.lang, job.aspect, JSON.stringify(job.topic).slice(0, 60));
    await renderOne(job);
    done++;
  } catch (e) {
    console.log("failed", job.id, String(e.message).slice(0, 300));
    fs.writeFileSync(path.join(OUT, `${job.id}.error.json`), JSON.stringify({ id: job.id, error: String(e.message).slice(0, 300) }));
  }
}
console.log("rendered", done, "of", jobs.length);
