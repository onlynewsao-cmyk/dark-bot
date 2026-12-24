# ═══════════════════════════════════════════════════════════════
# DARK BOT — imagem de produção (Northflank / qualquer host Docker)
# node + python3/pip (yt-dlp) — ffmpeg vem de ffmpeg-static (npm)
# ═══════════════════════════════════════════════════════════════
FROM node:22-slim

# python3 + pip para o yt-dlp (usado por !play/!ytd/!som) + ffmpeg/ffprobe
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-pip ffmpeg ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Dependências primeiro (cache de camadas). O postinstall aplica o patch Baileys,
# por isso o script precisa existir antes de npm ci.
COPY package.json package-lock.json ./
COPY scripts/patch-baileys-status-ack.js ./scripts/patch-baileys-status-ack.js
RUN npm ci --omit=dev \
 && (pip3 install --break-system-packages yt-dlp || pip3 install yt-dlp || true) \
 && mkdir -p /root/.config/yt-dlp \
 && printf -- '--js-runtimes node\n' > /root/.config/yt-dlp/config

COPY . .

ENV NODE_ENV=production \
    PORT=3000

EXPOSE 3000

CMD ["node", "src/index.js"]
