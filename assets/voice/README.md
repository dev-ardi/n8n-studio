# Referensi Suara Asli — Cimosphere Local Voice Cloning (OpenVoice v2)

Letakkan file rekaman suara asli Anda di folder ini dengan nama:
- **`user_voice_reference.wav`** *(atau `.mp3`, `.m4a`, `.ogg`, `.flac`)*

## Tips Rekaman Terbaik (Durasi 1–2 Menit)
1. **Durasi ideal:** 60–120 detik (1–2 menit) berbicara santai dalam Bahasa Indonesia dengan intonasi natural seperti saat menjelaskan materi.
2. **Kualitas audio:** Rekam di ruangan yang tenang, minim gema, dan tanpa musik latar.
3. **Format bebas:** `.wav`, `.mp3`, `.m4a`, atau `.ogg` (voice note Telegram/HP) — sistem otomatis menormalisasi ke `22050 Hz mono WAV`, membuang bagian hening (*silence trimming*), dan meng-cache *speaker embedding* Anda di `services/voice-cloner/cache/` sehingga render video berikutnya jauh lebih cepat.

## Cara Menggunakan
1. Salin file rekaman 1–2 menit Anda ke:
   `C:\Disk_O\real-project\n8n-studio\assets\voice\user_voice_reference.wav` *(atau `.mp3` / `.m4a`)*
2. (Opsional) Cek status & pre-extract embedding suara Anda:
   ```powershell
   python services\voice-cloner\voice_clone.py --check
   python services\voice-cloner\voice_clone.py --extract-se
   ```
3. Mulai produksi video seperti biasa lewat Telegram/Hermes — Local Video Worker otomatis mendeteksi file referensi Anda dan mengonversi narasi Bahasa Indonesia ke warna suara asli Anda menggunakan **OpenVoice v2 (CUDA GTX 1050)**.
