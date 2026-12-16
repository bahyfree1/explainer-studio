/**
 * Scene builder: turns (style, topic, script, aspect, lang) into a renderable project.
 * Produces <jobDir>/project/index.html + scene-data.json and prints the config path.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = process.env.EXPLAINER_ENGINE || "/engine";
const TEMPLATE = fs.readFileSync(path.join(__dirname, "scene/index.html"), "utf-8");

const VOICES = {
  ar: "ar-EG-SalmaNeural",
  en: "en-US-AriaNeural",
};

function luminance(hex) {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const r = parseInt(n.slice(0, 2), 16) / 255, g = parseInt(n.slice(2, 4), 16) / 255, b = parseInt(n.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function mixHex(hex, target, amount) {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const t = target.replace("#", "");
  const ch = (i) => Math.round(parseInt(n.slice(i, i + 2), 16) * (1 - amount) + parseInt(t.slice(i, i + 2), 16) * amount);
  return "#" + [0, 2, 4].map((i) => ch(i).toString(16).padStart(2, "0")).join("");
}
function saturation(hex) {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const r = parseInt(n.slice(0, 2), 16) / 255, g = parseInt(n.slice(2, 4), 16) / 255, b = parseInt(n.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
}

export function paletteToTheme(palette, stationId) {
  const cols = (palette || []).filter((c) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c));
  const byLum = [...cols].sort((a, b) => luminance(a) - luminance(b));
  const bySat = [...cols].sort((a, b) => saturation(b) - saturation(a));
  const dark = byLum[0] || "#111111";
  const light = byLum[byLum.length - 1] || "#FFFFFF";
  const light2 = byLum[byLum.length - 2] || light;
  const accent = bySat[0] || "#2E8BFF";
  const accent2 = bySat[1] || accent;
  const avgLum = cols.reduce((s, c) => s + luminance(c), 0) / Math.max(1, cols.length);
  // accents must read against the background: bright on dark, deep on light
  const targetLum = avgLum < 0.45 ? 0.62 : 0.32;
  const darkStation = /^(03|04|05|06|07|08)/.test(stationId || "");
  let variant = "light";
  if (avgLum < 0.34 || (darkStation && avgLum < 0.5)) variant = "dark";
  else if (avgLum > 0.6 && saturation(accent) > 0.55) variant = "bright";
  const score = (c) => Math.abs(luminance(c) - targetLum) - saturation(c) * 0.25;
  const ranked = [...cols].sort((a, b) => score(a) - score(b));
  let accentA = ranked[0] || accent;
  let accentB = ranked[1] || accentA;
  if (Math.abs(luminance(accentA) - targetLum) > 0.28) accentA = mixHex(accentA, variant === "dark" ? "#ffffff" : "#000000", 0.45);
  if (Math.abs(luminance(accentB) - targetLum) > 0.3) accentB = mixHex(accentB, variant === "dark" ? "#ffffff" : "#000000", 0.3);
  return {
    variant,
    colors: {
      bg0: variant === "dark" ? dark : light,
      bg1: variant === "dark" ? mixHex(dark, accentA, 0.18) : mixHex(light, accentA, variant === "bright" ? 0.3 : 0.1),
      ink: variant === "dark" ? light : dark,
      accent: accentA,
      accent2: accentB,
    },
  };
}

function splitSentences(text) {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const parts = cleaned.match(/[^.!?؟\n]+[.!?؟]?/g) || [cleaned];
  return parts.map((s) => s.trim()).filter(Boolean);
}

function tokensOf(sentence) {
  return sentence.split(/\s+/).filter(Boolean);
}

/** Align TTS words (which drop punctuation) back onto the original tokens. */
function attachWords(ttsWords, sentenceTokens, cursor) {
  const out = [];
  for (let i = 0; i < sentenceTokens.length; i++) {
    const w = ttsWords[cursor + i];
    out.push({
      text: sentenceTokens[i],
      start: w ? Number(w.start.toFixed(2)) : 0,
      end: w ? Number(w.end.toFixed(2)) : 0,
    });
  }
  return { words: out, next: cursor + sentenceTokens.length };
}

export async function buildProject({ jobDir, style, topic, script, aspect, lang, brand }) {
  const projectDir = path.join(jobDir, "project");
  fs.mkdirSync(projectDir, { recursive: true });

  const rtl = lang === "ar";
  const topicText = String(topic || "").trim().replace(/\s+/g, " ");
  const scriptText = String(script || "").trim().replace(/\s+/g, " ");
  const sentences = [topicText, ...splitSentences(scriptText)].filter(Boolean).slice(0, 9);
  if (!sentences.length) throw new Error("empty topic");

  const narration = sentences.join(" ");
  const voice = VOICES[lang] || VOICES.en;
  const wav = path.join(projectDir, "voice.wav");
  const capJson = path.join(projectDir, "tts.json");

  execFileSync("python3", [
    path.join(ENGINE, "core/audio/tts_align.py"),
    "--text", narration,
    "--voice", voice,
    "--out-wav", wav,
    "--out-json", capJson,
  ], { stdio: "pipe" });

  const tts = JSON.parse(fs.readFileSync(capJson, "utf-8"));
  const ttsWords = tts.words || [];

  let cursor = 0;
  const beats = [];
  sentences.forEach((sentence, i) => {
    const toks = tokensOf(sentence);
    const { words, next } = attachWords(ttsWords, toks, cursor);
    cursor = next;
    const start = i === 0 ? 0 : Math.max(0, words[0].start - 0.35);
    beats.push({ kind: i === 0 ? "title" : "line", idx: i === 0 ? 0 : i - 1, text: sentence, words, start, end: 0 });
  });
  // close the beats: each ends where the next begins; last ends after its final word
  for (let i = 0; i < beats.length; i++) {
    if (i < beats.length - 1) beats[i].end = beats[i + 1].start;
    else beats[i].end = Math.max(beats[i].words.at(-1)?.end || 2, beats[i].start + 2) + 0.9;
  }
  const lastEnd = beats[beats.length - 1].end;
  const outroStart = Math.round((lastEnd + 0.15) * 100) / 100;
  const duration = Math.round((outroStart + 2.6) * 10) / 10;
  beats.push({
    kind: "outro", idx: beats.length, text: "", words: [], start: outroStart, end: duration,
  });

  const theme = paletteToTheme(style.palette, style.station);
  const cfg = {
    title: topicText,
    brand: brand || "Star Kids Studio",
    lang,
    rtl,
    duration,
    bgm: style.bgm || "minimal_pad",
    narration,
    font: rtl ? "'Noto Sans Arabic', 'Noto Kufi Arabic', 'Noto Sans', sans-serif" : "Inter, 'Noto Sans', 'DejaVu Sans', sans-serif",
    variant: theme.variant,
    colors: theme.colors,
    outro: rtl ? "شكراً للمشاهدة" : "Thanks for watching",
    seed: style.id || "explainer",
    lineCount: Math.max(1, beats.filter((b) => b.kind === "line").length),
    chapters: beats.filter((b) => b.kind !== "outro").map((b) => ({ start: b.start, end: b.end, title: b.kind === "title" ? "Intro" : `Part ${b.idx + 1}`, text: b.text })),
    beats: beats.map((b) => ({ kind: b.kind, idx: b.idx, start: b.start, end: b.end, words: b.words })),
    events: beats.slice(1).map((b, i) => ({ t: Math.max(0, b.start - 0.05), sfx: i % 3 === 0 ? "whoosh" : "pop", gain: 0.35 })),
  };

  const html = TEMPLATE.replace(
    "<body>",
    `<body>\n<script>window.__CFG__ = ${JSON.stringify(cfg)};</script>`
  );
  fs.writeFileSync(path.join(projectDir, "index.html"), html);
  fs.writeFileSync(path.join(projectDir, "scene-data.json"), JSON.stringify(cfg, null, 1));
  return { projectDir, duration, aspect, voice, wav, narration, cfg };
}
