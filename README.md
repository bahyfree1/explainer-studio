# Explainer Studio · استوديو الشرح

A no-code page on top of [explainer-video](https://github.com/doorlessai/explainer-video): pick a visual style, type a topic or a short script, choose 9:16 or 16:9 and Arabic or English narration, press one button, and get a finished 1080p MP4 with a neural voice, music, sound effects and word-synced on-screen text.

صفحة بدون كود فوق محرك explainer-video: اختار شكل الفيديو، اكتب الموضوع أو نص قصير، اختار المقاس ولغة التعليق، واضغط زر واحد — والفيديو 1080p بيتعمل على السيرفر بسرعة وبصوت وموسيقى وكلام متزامن مع الصوت.

## What it does

- **132 styles** from the engine catalog, shown as thumbnails taken from the engine's own style cards.
- **Any topic**: the topic becomes the opening card and the first spoken line; every sentence you add becomes a beat with its own on-screen text.
- **Karaoke text**: each word lights up as the voice reaches it, in Arabic or English, right-to-left for Arabic.
- **Server-side render**: headless Chrome draws every frame, FFmpeg encodes H.264, `edge-tts` synthesises the voice, the mixer masters to -14 LUFS.
- **No account, no install, no API key** for the visitor.

## How it is built

```
app/
  server.mjs        HTTP server, style catalog, job queue, MP4 streaming with Range
  build.mjs         topic + script -> beats, TTS, style theme (palette -> light/dark/bright)
  scene/index.html  the scene runtime: background, motifs, karaoke word layout, brand, progress
  ui/               the Arabic-first, RTL, mobile page
Dockerfile          free Hugging Face Docker Space image (chromium + ffmpeg + edge-tts + engine)
```

The engine is not vendored: the image clones `doorlessai/explainer-video` at build time and this repo is cloned into `/app`.

## Run locally

```bash
git clone https://github.com/doorlessai/explainer-video /engine
npm --prefix /engine install
pip install edge-tts
EXPLAINER_ENGINE=/engine PORT=7860 node app/server.mjs
```

Then open http://localhost:7860. Requires Node 20+, Python 3, ffmpeg and Chrome/Chromium on PATH (or `CHROME_PATH`).

## Honest limits

- The 132 catalog templates are fixed demo films; they cannot be re-topic'd automatically. A generated video uses the chosen style's palette and music through one shared scene system, so it looks like that style family, not like the template's own bespoke artwork.
- One render at a time. A 20-second video takes about 1–2 minutes on a free 2-vCPU Space.
- Jobs and MP4s live in `/tmp` on the Space and are deleted after 3 hours.
