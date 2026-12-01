# =====================================================================
# Custom n8n image: n8n (distroless) + ffmpeg + python3 + edge-tts
#
# Mengapa multi-stage?
#   n8nio/n8n:latest (runtime base DHI) bersifat distroless -> TIDAK
#   memiliki package manager (apk). Karena itu seluruh dependency
#   dibangun di stage `alpine:latest`, lalu hasilnya disalin ke image
#   n8n final. Keduanya berbasis musl sehingga kompatibel.
# =====================================================================

# ---------- Stage 1: Builder (apk + install semua dependency) ----------
FROM alpine:latest AS deps

RUN apk add --no-cache \
        ffmpeg \
        python3 \
        py3-pip \
    && pip3 install --break-system-packages --no-cache-dir \
        edge-tts

# Kumpulkan semua binary + stdlib + shared libraries (via ldd) ke satu
# direktori agar COPY di stage 2 deterministik dan lengkap (termasuk
# library transif dependency ffmpeg & python).
RUN set -eux; \
    mkdir -p /deps/bin /deps/lib /deps/pylib; \
    cp /usr/bin/ffmpeg /usr/bin/ffprobe /deps/bin/; \
    cp /usr/bin/edge-tts /deps/bin/; \
    cp -a /usr/bin/python3* /usr/bin/pip* /deps/bin/; \
    cp -a /usr/lib/python3* /deps/pylib/; \
    cp /usr/lib/libpython3*.so* /deps/lib/ 2>/dev/null || true; \
    for f in /usr/bin/ffmpeg /usr/bin/ffprobe /usr/bin/python3; do \
        if [ -e "$f" ]; then \
            ldd "$f" | awk '{print $3}' | grep -E '^/' | sort -u | while read -r lib; do \
                [ -e "$lib" ] && cp -L "$lib" /deps/lib/ || true; \
            done; \
        fi; \
    done

# ---------- Stage 2: Final image (n8n distroless) ----------
FROM n8nio/n8n:latest

# ffmpeg / ffprobe / edge-tts / python3 / pip
COPY --from=deps /deps/bin/* /usr/bin/
# Python stdlib + site-packages (berisi paket edge-tts & dependencies)
COPY --from=deps /deps/pylib/ /usr/lib/
# Shared libraries yang dibutuhkan ffmpeg & python
COPY --from=deps /deps/lib/* /usr/lib/
# CA certificates untuk koneksi HTTPS edge-tts
COPY --from=deps /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt

# Catatan: TIDAK usah chmod di sini. Image DHI n8n memproteksi /usr/bin,
# dan COPY sudah mempertahankan mode executable dari file yang disalin.

# Direktori kerja untuk hasil render audio/video (di-mount via volume)
RUN mkdir -p /home/node/.n8n-files \
    && chown -R node:node /home/node

# Kembalikan user ke 'node' demi keamanan
USER node