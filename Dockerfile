FROM node:20-bookworm

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium ffmpeg python3 python3-pip git ca-certificates curl \
      fonts-noto-core fonts-noto-arabic fonts-liberation fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

RUN pip3 install --no-cache-dir --break-system-packages edge-tts

ENV CHROME_PATH=/usr/bin/chromium
WORKDIR /engine
RUN git clone --depth 1 https://github.com/doorlessai/explainer-video.git /engine \
    && npm install --omit=dev --no-audit --no-fund

WORKDIR /app
RUN git clone --depth 1 https://github.com/bahyfree1/explainer-studio.git /app

ENV EXPLAINER_ENGINE=/engine \
    PORT=7860 \
    STUDIO_DATA=/tmp/studio-data \
    STUDIO_BRAND="Star Kids Studio"

EXPOSE 7860
CMD ["node", "/app/app/server.mjs"]
