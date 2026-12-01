# n8n Studio — Automation Content Edukasi TikTok & YouTube Shorts

**Versi dokumen:** 1.0  
**Tanggal:** 18 September 2026  
**Target:** n8n self-hosted lokal via Docker  
**Bahasa workflow & konten:** Bahasa Indonesia  
**Prinsip utama:** hanya Google Sheet yang dioperasikan manual; setelah baris content siap, seluruh pipeline berjalan otomatis sampai publikasi dan pencatatan hasil.

---

## 1. Tujuan Project

Membangun content factory otomatis dengan alur:

```text
GOOGLE SHEET (INPUT MANUAL)
        |
        v
[VALIDASI + NORMALISASI]
        |
        v
[AI CONTENT PLANNER]
        |
        +----> [AI VOICE SCRIPT]
        |
        +----> [AI VISUAL DIRECTOR]
        |
        +----> [AI SOCIAL METADATA]
        |
        v
[TEXT-TO-SPEECH LOKAL]
        |
        v
[GENERATE VISUAL / VIDEO LOKAL]
        |
        v
[SUBTITLE / TIMING]
        |
        v
[FFMPEG RENDER 9:16]
        |
        v
[QC / VALIDASI FILE]
        |
        +--------------------+
        |                    |
        v                    v
 [YOUTUBE UPLOAD]      [TIKTOK DIRECT POST]
        |                    |
        +---------+----------+
                  v
          [UPDATE GOOGLE SHEET]
                  |
                  v
              DONE / ERROR
```

### Prinsip desain

1. **n8n = otak/orchestrator**, bukan mesin AI utama.
2. **AI teks, TTS, rendering, dan visual sebisa mungkin lokal** agar tidak tergantung kuota API.
3. **Google Sheet = control plane** untuk ide, parameter, jadwal, status, dan hasil.
4. Semua tahap mengirim data dengan **schema JSON yang konsisten**.
5. Workflow harus **idempotent**: satu `content_id` tidak boleh di-upload dua kali hanya karena trigger berjalan ulang.
6. Setiap tahap menulis status agar kegagalan dapat dilanjutkan dari tahap tertentu.

---

# 2. Arsitektur Final

## 2.1 Komponen

| Komponen | Fungsi | Biaya API | Lokasi |
|---|---|---:|---|
| n8n | Orkestrasi workflow | Gratis self-hosted | Docker |
| Google Sheets | Queue/input + logging | Gratis untuk penggunaan normal | Cloud |
| Ollama | LLM lokal untuk script/prompt/metadata | Tidak ada biaya API | Host / container |
| Model LLM | Menulis script dan prompt visual | Tidak ada biaya API | Lokal |
| Piper TTS | Voice Indonesia lokal | Tidak ada biaya API | Host / container |
| Faster-Whisper | Timestamp subtitle lokal | Tidak ada biaya API | Host / container |
| ComfyUI | Generate image/video lokal | Tidak ada biaya API | Host / container |
| FFmpeg | Assembly video | Tidak ada biaya API | n8n container / worker |
| YouTube Data API | Upload Shorts | API quota, bukan subscription | Cloud |
| TikTok Content Posting API | Direct Post | API, approval diperlukan untuk public | Cloud |

Google Sheets Trigger mendukung event `Row added`, `Row updated`, dan `Row added or updated`. Jadi setelah row berubah ke kondisi siap produksi, n8n dapat memulai pipeline tanpa operasi manual kedua. https://docs.n8n.io/integrations/builtin/trigger-nodes/n8n-nodes-base.googlesheetstrigger

Ollama menyediakan API lokal dan dapat diakses dari n8n melalui credential Ollama. Untuk n8n yang berjalan di Docker Desktop, dokumentasi Ollama memberi pola `http://host.docker.internal:11434`; pada Linux, `host.docker.internal` perlu ditambahkan ke Docker dengan `extra_hosts`. https://github.com/ollama/ollama/blob/main/docs/integrations/n8n.mdx

Piper memiliki voice Bahasa Indonesia `id_ID` dan menyediakan HTTP server sehingga n8n dapat memanggil TTS melalui HTTP. https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_HTTP.md

ComfyUI dapat menerima workflow dalam format API; contoh resmi menggunakan endpoint `/prompt`, dan workflow dapat diekspor dari UI ke API format. https://github.com/Comfy-Org/ComfyUI/blob/master/script_examples/basic_api_example.py

---

# 3. Definisi INPUT / EXECUTION / OUTPUT

Ini adalah pembagian utama yang harus digunakan saat membangun workflow di n8n.

## INPUT

### Sumber
**Google Sheet → tab `CONTENT_QUEUE`**

### Yang diisi manual

| Field | Contoh | Wajib |
|---|---|---|
| `content_id` | EDU-0001 | Ya |
| `status` | READY | Ya |
| `topic` | Kenapa langit berwarna biru? | Ya |
| `angle` | Penjelasan untuk pemula | Ya |
| `audience` | Pelajar SMP | Ya |
| `language` | id-ID | Ya |
| `duration_sec` | 45 | Ya |
| `tone` | Santai, penasaran | Ya |
| `cta` | Follow untuk fakta berikutnya | Tidak |
| `source_notes` | Rayleigh scattering, sumber NASA | Tidak |
| `visual_style` | realistic documentary | Tidak |
| `voice` | id_ID | Tidak |
| `publish_at` | 2026-09-18T19:30:00+07:00 | Tidak |
| `publish_youtube` | TRUE | Ya |
| `publish_tiktok` | TRUE | Ya |
| `title_override` | kosong | Tidak |
| `description_override` | kosong | Tidak |
| `hashtags_override` | kosong | Tidak |
| `retry_stage` | kosong | Tidak |

### Rule INPUT

- `status=READY` adalah sakelar produksi.
- `status=DRAFT` tidak boleh diproses.
- `content_id` harus unik.
- `duration_sec` disarankan 30–60 detik untuk MVP.
- Gunakan `source_notes` untuk fakta penting atau batasan topik.
- Jangan masukkan password/API key/token ke Sheet.

---

# 4. Struktur Google Sheet

Buat satu spreadsheet bernama misalnya:

**`CONTENT_FACTORY`**

## Tab 1 — `CONTENT_QUEUE`

Header yang disarankan:

```text
content_id
status
topic
angle
audience
language
duration_sec
tone
cta
source_notes
visual_style
voice
publish_at
publish_youtube
publish_tiktok
title_override
description_override
hashtags_override
retry_stage
hook
script_voice
scene_plan_json
visual_prompts_json
title_generated
description_generated
hashtags_generated
audio_path
subtitle_path
video_path
youtube_video_id
youtube_url
tiktok_publish_id
tiktok_status
render_status
youtube_status
publish_status
error_stage
error_message
created_at
updated_at

```

## Tab 2 — `SETTINGS`

Contoh:

```text
key,value
brand_name,Nama Channel
brand_description,Edukasi singkat yang gampang dipahami
default_language,id-ID
default_duration_sec,45
default_voice,id_ID
output_width,1080
output_height,1920
fps,30
content_category,Education
youtube_category_id,27
default_privacy,private
tiktok_default_privacy,PUBLIC_TO_EVERYONE
```

## Tab 3 — `RUN_LOG`

```text
run_id
content_id
stage
started_at
finished_at
status
execution_id
message
```

---

# 5. Yang Harus Disiapkan Sebelum Masuk Workflow n8n

## A. n8n lokal

Pastikan n8n dapat berjalan stabil melalui Docker dan mempunyai volume persisten.

Yang harus tersedia:

```text
n8n
Docker / Docker Compose
persistent volume untuk /home/node/.n8n
folder shared untuk media
```

Karena workflow akan membuat file audio/video, folder host harus di-mount ke container n8n. n8n menjelaskan bahwa saat self-hosted dengan Docker, path yang dipakai node file mengacu ke filesystem **container**, sehingga host directory harus dimount sebagai volume. Mulai n8n 2.0, pembatasan filesystem juga berubah; gunakan absolute path dan atur `N8N_RESTRICT_FILE_ACCESS_TO` sesuai kebutuhan. https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.readwritefile

Contoh struktur host:

```text
n8n-studio/
├─ docker-compose.yml
├─ data/
│  ├─ n8n/
│  └─ media/
│     ├─ input/
│     ├─ audio/
│     ├─ visuals/
│     ├─ subtitles/
│     ├─ renders/
│     ├─ final/
│     └─ failed/
└─ services/
   ├─ scripts/
   ├─ piper/
   ├─ whisper/
   └─ comfyui/
```

---

# 6. Ollama untuk AI Teks

## Pilihan arsitektur

**Opsi A — Ollama di host, n8n di Docker.**

Ini paling mudah untuk project lokal.

Contoh connectivity dari n8n:

```text
http://host.docker.internal:11434
```

Untuk Linux yang belum menyediakan host alias tersebut, tambahkan:

```yaml
extra_hosts:
  - "host.docker.internal:host-gateway"
```

Ollama mendukung OpenAI-compatible API, selain API native. https://ollama.com/blog/openai-compatibility

## Model LLM

Tidak perlu mengunci project pada satu model. Pilih model instruct yang cukup ringan sesuai RAM/VRAM komputer. Tujuan awal bukan mengejar model terbesar, tetapi workflow yang stabil.

Minimal kemampuan model:

- Bahasa Indonesia bagus.
- JSON output cukup konsisten.
- Mampu membuat hook, script, CTA, dan visual prompt.
- Context window cukup untuk source notes.

## Uji koneksi

Di terminal host:

```bash
curl http://localhost:11434/api/tags
```

Dari container n8n:

```bash
docker exec -it <nama-container-n8n> sh
```

Lalu:

```bash
wget -qO- http://host.docker.internal:11434/api/tags
```

Jika JSON model muncul, koneksi sudah benar.

---

# 7. Piper TTS untuk Voice Indonesia

Piper menyediakan voice Bahasa Indonesia (`id_ID`) dan HTTP server pada port 5000 dalam contoh dokumentasinya. Endpoint `/synthesize` menerima JSON berisi `text` dan opsi voice. https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_HTTP.md

## Jalur

```text
AI Voice Script
      |
      v
HTTP Request -> Piper /synthesize
      |
      v
WAV
```

Contoh request:

```json
{
  "text": "Ini adalah contoh narasi edukasi singkat.",
  "voice": "<VOICE_ID_ANDA>",
  "length_scale": 1.0
}
```

Catatan penting: voice yang tersedia harus dicek pada versi voice/model yang benar-benar Anda download. Jangan hard-code nama voice sebelum endpoint `/voices` menunjukkan voice tersebut.

---

# 8. Faster-Whisper untuk Subtitle

Setelah WAV selesai:

```text
WAV
 |
 v
Faster-Whisper
 |
 v
word / segment timestamps
 |
 v
SRT / ASS
```

Faster-Whisper mendukung word timestamps sehingga subtitle dapat disejajarkan lebih rapi dengan audio. https://github.com/SYSTRAN/faster-whisper/blob/master/faster_whisper/transcribe.py

MVP dapat dimulai dengan **segment captions** agar lebih ringan. Tahap lanjutan dapat memakai word-level captions.

---

# 9. ComfyUI untuk Visual / AI Video

## Jalur MVP yang direkomendasikan

Jangan langsung memaksa text-to-video untuk semua scene. Bangun dulu pipeline stabil berikut:

```text
AI Visual Director
      |
      v
Scene prompts
      |
      v
ComfyUI -> 4–8 gambar per video
      |
      v
FFmpeg -> zoom/pan/cut/transitions
      |
      v
Final vertical video
```

Keuntungan:

- Jauh lebih ringan daripada text-to-video penuh.
- Lebih deterministik.
- Lebih mudah dikontrol.
- Lebih mudah di-debug.
- Tetap dapat terlihat seperti video edukasi profesional dengan motion, zoom, crop, overlay, dan subtitle.

## Upgrade ke AI video

Setelah pipeline stabil, ganti satu node visual dengan ComfyUI video workflow.

ComfyUI dapat menjalankan workflow melalui `/prompt` dan contoh resmi menyediakan format API untuk workflow yang diekspor dari UI. https://github.com/Comfy-Org/ComfyUI/blob/master/script_examples/basic_api_example.py

Model video open-source seperti HunyuanVideo-1.5 dan LTX-2 tersedia dengan dukungan ComfyUI, tetapi kebutuhan GPU/VRAM jauh lebih besar daripada pipeline image-to-video sederhana. https://github.com/Tencent-Hunyuan/HunyuanVideo-1.5 https://github.com/Lightricks/LTX-Video

**Rekomendasi:** jadikan full AI-video sebagai `visual_mode=VIDEO_AI`, sedangkan default MVP adalah `visual_mode=IMAGE_MOTION`.

---

# 10. FFmpeg sebagai Mesin Render

FFmpeg bertugas menggabungkan:

```text
visuals + voice + subtitles + music(optional) + branding(optional)
```

menjadi:

```text
MP4
H.264
1080x1920
30 fps
```

Jangan generate video final langsung dari AI. Pisahkan `generation` dan `rendering` supaya setiap tahap dapat diganti tanpa membangun ulang semuanya.

---

# 11. Docker Service Tambahan

Contoh arsitektur:

```yaml
services:
  n8n:
    image: docker.n8n.io/n8nio/n8n
    ports:
      - "5678:5678"
    volumes:
      - ./data/n8n:/home/node/.n8n
      - ./data/media:/data/media
      - ./services/scripts:/data/scripts
    extra_hosts:
      - "host.docker.internal:host-gateway"

  # opsional jika ingin Ollama sebagai container
  ollama:
    image: ollama/ollama
    volumes:
      - ./data/ollama:/root/.ollama
    ports:
      - "11434:11434"

  piper:
    # gunakan image/build yang Anda pilih untuk Piper
    # expose port HTTP internal 5000
    ports:
      - "5000:5000"

  whisper:
    # optional: service lokal untuk faster-whisper
    # expose REST endpoint internal, misalnya 8000
    ports:
      - "8000:8000"

  comfyui:
    # optional: gunakan build/image yang sesuai GPU host
    ports:
      - "8188:8188"
```

**Jangan copy-paste compose ini sebagai production final.** Bagian Ollama/Piper/Whisper/ComfyUI sangat tergantung OS, GPU, driver, image yang dipilih, dan cara Anda ingin menyimpan model. Gunakan bagian ini sebagai arsitektur, bukan satu-satunya deployment recipe.

---

# 12. PERAN NODE n8n

Workflow utama sebaiknya dibuat sebagai node-node berikut.

```text
01 Google Sheets Trigger
02 Get/Read Row
03 Code — Normalize Input
04 IF — status == READY
05 IF — duplicate/idempotency check
06 AI — Content Planner
07 AI — Voice Script
08 AI — Visual Director
09 AI — Social Metadata
10 Code — Parse/Validate JSON
11 HTTP — Piper TTS
12 Execute Command — Whisper
13 HTTP — ComfyUI Queue
14 Wait / Poll — ComfyUI
15 Read Files — Visuals
16 Execute Command — FFmpeg Render
17 Execute Command — FFprobe QC
18 IF — publish_youtube
19 YouTube — Upload Video
20 IF — publish_tiktok
21 HTTP — TikTok Creator Info
22 HTTP — TikTok Direct Post Init
23 HTTP — TikTok Upload
24 HTTP — TikTok Status
25 Google Sheets — Update Row
26 Error path — Log Error
```

Loop Over Items digunakan bila ada array scene atau beberapa item yang harus diproses satu per satu; Batch Size `1` cocok jika ingin setiap scene diproses terpisah. https://docs.n8n.io/flow-logic/looping/

Execute Command cocok untuk proses seperti ffmpeg karena n8n self-hosted dapat menjalankan shell command pada container yang menjalankan n8n. Pada n8n 2.x, node ini dinonaktifkan secara default karena alasan keamanan, dan command yang dipanggil melalui Docker harus tersedia **di dalam container n8n**, bukan hanya di host. https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.executecommand

---

# 13. BUILD WORKFLOW — LANGKAH DEMI LANGKAH

## STEP 1 — Google Sheets Trigger

Tambahkan node:

**`Google Sheets Trigger`**

### Event

Gunakan:

```text
Row Added or Updated
```

### Sheet

Pilih:

```text
CONTENT_FACTORY / CONTENT_QUEUE
```

### Tujuan

Setiap row berubah, workflow mendapat satu item.

---

## STEP 2 — Normalize Input

Tambahkan node **Code**.

Tujuan:

- trimming string
- default value
- convert boolean
- create `run_id`
- create `work_dir`
- normalize `duration_sec`

Contoh Code:

```javascript
const crypto = require('crypto');

const row = $json;
const contentId = String(row.content_id || '').trim();

if (!contentId) {
  throw new Error('content_id wajib diisi');
}

const allowedStatuses = ['DRAFT', 'READY', 'PROCESSING', 'DONE', 'ERROR'];
const status = String(row.status || 'DRAFT').trim().toUpperCase();

if (!allowedStatuses.includes(status)) {
  throw new Error(`status tidak valid: ${status}`);
}

const runId = `${contentId}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

return [{
  json: {
    ...row,
    content_id: contentId,
    status,
    language: row.language || 'id-ID',
    duration_sec: Number(row.duration_sec || 45),
    tone: row.tone || 'santai, jelas, edukatif',
    voice: row.voice || 'id_ID',
    visual_style: row.visual_style || 'clean educational documentary',
    publish_youtube: String(row.publish_youtube).toUpperCase() === 'TRUE',
    publish_tiktok: String(row.publish_tiktok).toUpperCase() === 'TRUE',
    run_id: runId,
    work_dir: `/data/media/${contentId}`,
    now_iso: new Date().toISOString(),
  },
}];
```

---

## STEP 3 — IF READY

Tambahkan node **IF**.

Condition:

```text
{{$json.status}} equals READY
```

False → Stop / no-op.

True → lanjut.

---

## STEP 4 — Idempotency Check

Sebelum generate apa pun, cek apakah:

```text
youtube_video_id sudah ada
atau
publish_status == PUBLISHED
```

Jika ada → stop.

Jika belum → lanjut.

Untuk versi awal, bisa memakai nilai dalam Sheet sebagai database sederhana. Ketika scale mulai naik, pindahkan state ke PostgreSQL.

---

# 14. AI NODE 1 — CONTENT PLANNER

Jangan langsung minta AI menulis script final. Pisahkan perannya.

### Input

```text
TOPIC
ANGLE
AUDIENCE
DURATION
TONE
SOURCE_NOTES
CTA
```

### Output JSON

```json
{
  "hook": "...",
  "core_message": "...",
  "key_points": [
    "...",
    "...",
    "..."
  ],
  "structure": [
    "hook",
    "explanation",
    "example",
    "cta"
  ],
  "fact_notes": [
    "..."
  ]
}
```

### System Prompt

```text
Kamu adalah Content Planner untuk channel edukasi berbahasa Indonesia.

Tugas:
- mengubah ide menjadi struktur video pendek;
- utamakan kejelasan dan akurasi;
- jangan menambah fakta spesifik yang tidak didukung source_notes;
- jangan clickbait yang menyesatkan;
- buat hook yang membuat penonton ingin tahu;
- targetkan durasi yang diberikan.

Kembalikan JSON valid saja.
```

### User Prompt

```text
Topic: {{$json.topic}}
Angle: {{$json.angle}}
Audience: {{$json.audience}}
Language: {{$json.language}}
Duration: {{$json.duration_sec}} seconds
Tone: {{$json.tone}}
CTA: {{$json.cta}}
Source notes: {{$json.source_notes}}
```

---

# 15. AI NODE 2 — VOICE SCRIPT

Input berasal dari hasil planner.

### Output JSON

```json
{
  "narration": "...",
  "caption_lines": [
    "...",
    "...",
    "..."
  ],
  "estimated_duration_sec": 44
}
```

### Prompt

```text
Kamu adalah scriptwriter video edukasi short-form Indonesia.

Tulis naskah yang terdengar natural ketika dibacakan.

Aturan:
- bahasa percakapan;
- hindari pembukaan panjang;
- kalimat pendek;
- 1 ide utama per kalimat;
- jangan menulis stage direction ke dalam narration;
- jangan mengarang fakta baru;
- pertahankan makna source notes;
- akhiri dengan CTA yang tidak memaksa;
- sesuaikan dengan target durasi.

Output JSON valid:
{
  "narration": "...",
  "caption_lines": ["..."],
  "estimated_duration_sec": 0
}
```

---

# 16. AI NODE 3 — VISUAL DIRECTOR

Node ini tidak menulis voice script.

### Input

```text
TOPIC
NARRATION
VISUAL_STYLE
DURATION
```

### Output

```json
{
  "scenes": [
    {
      "scene_id": 1,
      "duration_sec": 4,
      "visual_type": "image",
      "prompt": "...",
      "motion": "slow_zoom_in",
      "on_screen_text": "..."
    }
  ]
}
```

Contoh rule:

- 45 detik → 7–10 scene.
- Hook scene 1 harus menarik.
- Satu scene jangan terlalu banyak informasi.
- Prompt harus cocok untuk generator visual.
- Hindari teks panjang di dalam gambar AI; subtitle dikerjakan FFmpeg.

---

# 17. AI NODE 4 — SOCIAL METADATA

### Output

```json
{
  "title": "Kenapa langit berwarna biru?",
  "description": "Penjelasan singkat ...",
  "hashtags": [
    "#edukasi",
    "#sains",
    "#fakta"
  ]
}
```

Gunakan `title_override`, `description_override`, dan `hashtags_override` bila user mengisi manual di Sheet.

---

# 18. JSON VALIDATION

Tambahkan node Code setelah seluruh AI text generation.

Validasi minimal:

```text
hook !== empty
narration !== empty
scenes.length >= 3
estimated_duration_sec > 0
title !== empty
```

Bila gagal:

```text
status = ERROR
error_stage = AI_VALIDATION
```

Kemudian update Sheet.

Jangan lanjut ke rendering.

---

# 19. GENERATE VOICE

Tambahkan **HTTP Request** ke Piper.

### Method

```text
POST
```

### URL

```text
http://piper:5000/synthesize
```

atau jika Piper berjalan di host:

```text
http://host.docker.internal:5000/synthesize
```

### Body

```json
{
  "text": "={{$json.script_voice.narration}}",
  "voice": "={{$json.voice}}",
  "length_scale": 1
}
```

Simpan binary output sebagai:

```text
voice.wav
```

Kemudian tulis ke:

```text
/data/media/{{$json.content_id}}/audio/voice.wav
```

Gunakan **Read/Write Files from Disk** untuk menyimpan binary. Node ini memang dirancang untuk membaca/menulis file pada mesin tempat n8n berjalan. https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.readwritefile

---

# 20. CREATE SUBTITLE

Panggil service/script Faster-Whisper.

Input:

```text
voice.wav
language=id
word_timestamps=true
```

Output:

```text
subtitles.srt
```

Simpan:

```text
/data/media/{{$json.content_id}}/subtitles/subtitles.srt
```

---

# 21. GENERATE VISUAL

## MODE A — IMAGE_MOTION

Untuk setiap `scene`:

```text
AI scene prompt
        |
        v
ComfyUI
        |
        v
PNG
```

Node flow:

```text
Visual Director
   |
Split Out / Loop Over Items
   |
HTTP Request -> http://comfyui:8188/prompt
   |
Wait / polling
   |
HTTP Request -> /history/{prompt_id}
   |
Read file
```

ComfyUI menyediakan API queue melalui `/prompt`; contoh resmi menunjukkan `POST` workflow ke endpoint tersebut dan mengambil output setelah eksekusi. https://github.com/Comfy-Org/ComfyUI/blob/master/script_examples/basic_api_example.py https://github.com/Comfy-Org/ComfyUI/blob/master/script_examples/websockets_api_example.py

## MODE B — VIDEO_AI

Scene prompt masuk ke workflow video ComfyUI yang Anda export dalam API format.

Output ideal per scene:

```text
scene_001.mp4
scene_002.mp4
...
```

Mode ini sebaiknya diaktifkan setelah mode image-motion stabil.

---

# 22. RENDER FINAL DENGAN FFMPEG

Struktur final:

```text
/data/media/EDU-0001/
├─ audio/
│  └─ voice.wav
├─ subtitles/
│  └─ subtitles.srt
├─ visuals/
│  ├─ scene_001.png
│  ├─ scene_002.png
│  └─ ...
└─ final/
   └─ EDU-0001.mp4
```

## Perintah konsep

```bash
ffmpeg \
  -y \
  -framerate 30 \
  -i /data/media/EDU-0001/visuals/scene_%03d.png \
  -i /data/media/EDU-0001/audio/voice.wav \
  -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,subtitles=/data/media/EDU-0001/subtitles/subtitles.srt" \
  -c:v libx264 \
  -pix_fmt yuv420p \
  -c:a aac \
  -b:a 128k \
  -r 30 \
  /data/media/EDU-0001/final/EDU-0001.mp4
```

**Catatan:** command produksi harus dibuat dinamis dari `$json.content_id` dan scene timing. Untuk image-motion, gunakan filter `zoompan` atau buat clip per scene lalu concat.

---

# 23. QC / VALIDASI FINAL

Jangan upload file tanpa pemeriksaan.

Gunakan `ffprobe` / FFmpeg untuk mengecek:

```text
file exists
codec = h264
container = mp4
width = 1080
height = 1920
fps = 30
has audio = true
duration <= target limit
file size > 0
```

Contoh:

```bash
ffprobe -v error \
-show_entries format=duration \
-show_entries stream=codec_name,width,height,r_frame_rate,codec_type \
-of json \
/data/media/EDU-0001/final/EDU-0001.mp4
```

Jika QC gagal:

```text
render_status = QC_FAILED
status = ERROR
error_stage = QC
```

---

# 24. OUTPUT — YOUTUBE SHORTS

n8n mempunyai built-in YouTube node dengan operasi **Video → Upload a video**. https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.youtube

YouTube Data API juga menyediakan endpoint `videos.insert` untuk upload video dan metadata. API menggunakan quota; Google menyebut default project quota 10.000 unit/hari dan quota dapat berubah. https://developers.google.com/youtube/v3/getting-started https://developers.google.com/youtube/v3/docs/videos

## Credential

Buat OAuth client di Google Cloud dan gunakan credential YouTube OAuth2 di n8n.

## Node

```text
YouTube
Resource: Video
Operation: Upload
Binary Property: data / nama binary file final Anda
Title: {{$json.title_generated}}
Category: 27 (Education) atau sesuai channel Anda
Privacy: private untuk tahap testing
Description: {{$json.description_generated}}
Tags: {{$json.hashtags_generated}}
```

## Testing pertama

Selalu mulai dengan:

```text
privacyStatus = private
```

Setelah upload berhasil dan metadata benar, baru ubah mode publik/scheduled sesuai kebutuhan.

YouTube mengategorikan video persegi atau vertikal hingga 3 menit sebagai Shorts untuk upload yang memenuhi ketentuan saat ini. https://support.google.com/youtube/answer/15424877

---

# 25. OUTPUT — TIKTOK

## Hal penting yang harus diketahui sebelum membangun node

TikTok memiliki **Content Posting API** untuk Direct Post dan Upload-to-Draft. Direct Post membutuhkan app TikTok Developer, konfigurasi Content Posting API, scope `video.publish`, dan otorisasi creator. Dokumentasi TikTok saat ini juga menyatakan bahwa client yang belum diaudit akan membatasi konten yang diposting melalui Direct Post ke mode private sampai audit selesai. https://developers.tiktok.com/docs/en/content-posting-api-get-started https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post

Jadi ada dua kondisi:

### TikTok MODE A — Direct Post

```text
n8n
 |
 +-> creator_info/query
 |
 +-> video/init
 |
 +-> upload binary / pull from verified URL
 |
 +-> status/fetch
 |
 +-> Sheet
```

Ini adalah jalur full automation.

### TikTok MODE B — Upload Draft

```text
n8n -> TikTok Upload API -> draft -> notifikasi TikTok -> user final publish
```

Ini **bukan full publish automation**, sehingga hanya dipakai sebagai fallback/testing. TikTok menjelaskan bahwa Upload API meminta user melanjutkan proses di TikTok setelah draft diterima. https://developers.tiktok.com/docs/en/content-posting-api-reference-upload-video

---

# 26. TIKTOK DIRECT POST — NODE DETAIL

## Node 1 — Creator Info

```text
POST
https://open.tiktokapis.com/v2/post/publish/creator_info/query/
```

Header:

```text
Authorization: Bearer {{$env.TIKTOK_ACCESS_TOKEN}}
Content-Type: application/json
```

Simpan response:

```text
privacy_level_options
max_video_post_duration_sec
creator metadata
```

## Node 2 — Init Video

```text
POST
https://open.tiktokapis.com/v2/post/publish/video/init/
```

Body konsep:

```json
{
  "post_info": {
    "title": "{{$json.title_generated}}",
    "privacy_level": "{{$json.tiktok_privacy}}",
    "disable_duet": false,
    "disable_comment": false,
    "disable_stitch": false,
    "is_aigc": true
  },
  "source_info": {
    "source": "FILE_UPLOAD",
    "video_size": 0,
    "chunk_size": 10000000,
    "total_chunk_count": 1
  }
}
```

TikTok mensyaratkan `video.publish` untuk Direct Post. `source_info` dapat memilih `FILE_UPLOAD` atau `PULL_FROM_URL`; ukuran/chunk diperlukan untuk upload file. https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post

## Node 3 — Upload

Gunakan `upload_url` yang dikembalikan TikTok.

Method:

```text
PUT
```

Header minimal:

```text
Content-Type: video/mp4
Content-Length: <bytes>
Content-Range: bytes 0-<last>/<total>
```

TikTok mendokumentasikan batas ukuran chunk 5 MB–64 MB, dengan final chunk dapat lebih besar hingga 128 MB. https://developers.tiktok.com/docs/en/content-posting-api-media-transfer-guide

## Node 4 — Publish Status

```text
POST
https://open.tiktokapis.com/v2/post/publish/status/fetch/
```

Body:

```json
{
  "publish_id": "{{$json.publish_id}}"
}
```

Kemudian polling sampai:

```text
success
or
failed
```

---

# 27. UPDATE GOOGLE SHEET

Setelah semua output selesai, update row berdasarkan `content_id`.

Contoh hasil:

```text
status = DONE
render_status = SUCCESS
youtube_status = PUBLISHED
youtube_video_id = abc123
youtube_url = https://youtube.com/shorts/abc123
tiktok_publish_id = v_pub_url~...
tiktok_status = PUBLISHED
publish_status = COMPLETE
updated_at = 2026-09-18T...
```

Jika salah satu platform gagal tetapi video berhasil dibuat:

```text
status = PARTIAL
publish_status = PARTIAL
```

Jangan menandai `DONE` jika output yang diwajibkan user belum lengkap.

---

# 28. ERROR HANDLING

Gunakan pola:

```text
TRY
 |
 v
Stage
 |
 +---- success ----> next stage
 |
 +---- failure ----> Error Handler
```

Minimal error fields:

```text
error_stage
error_message
error_timestamp
execution_id
retry_stage
```

## Contoh

Jika Piper gagal:

```text
status = ERROR
error_stage = TTS
retry_stage = TTS
```

Jika render gagal:

```text
status = ERROR
error_stage = RENDER
retry_stage = RENDER
```

Jika YouTube gagal tetapi TikTok belum dijalankan:

```text
status = ERROR
error_stage = YOUTUBE
retry_stage = YOUTUBE
```

---

# 29. WORKFLOW RETRY

Buat workflow kedua bernama:

**`WF_CONTENT_RETRY`**

Trigger:

```text
Schedule Trigger
```

Misalnya setiap 10 menit.

Lalu:

```text
Google Sheets Read Rows
        |
        v
Filter status == ERROR
        |
        v
Switch retry_stage
        |
        +-> AI
        +-> TTS
        +-> VISUAL
        +-> RENDER
        +-> YOUTUBE
        +-> TIKTOK
```

Dengan ini workflow utama tidak harus mengulang dari awal.

---

# 30. WORKFLOW TERPISAH YANG DISARANKAN

Jangan jadikan semuanya satu workflow raksasa dalam jangka panjang.

## `WF_CONTENT_INGEST`

```text
Google Sheets Trigger
 -> normalize
 -> validate
 -> set PROCESSING
 -> Execute Workflow: WF_CONTENT_GENERATE
```

## `WF_CONTENT_GENERATE`

```text
Planner
 -> Voice Script
 -> Visual Director
 -> Metadata
 -> TTS
 -> Visuals
 -> Subtitle
 -> Render
 -> QC
```

## `WF_CONTENT_PUBLISH`

```text
Read finished render
 -> YouTube
 -> TikTok
 -> update Sheet
```

## `WF_CONTENT_RETRY`

```text
Schedule
 -> scan errors
 -> retry from stage
```

Pemisahan ini membuat debugging jauh lebih mudah.

---

# 31. STATE MACHINE

Gunakan status yang jelas:

```text
DRAFT
  |
  v
READY
  |
  v
PROCESSING
  |
  +----> ERROR
  |
  v
RENDERED
  |
  v
PUBLISHING
  |
  +----> PARTIAL
  |
  v
DONE
```

Tambahkan stage:

```text
INPUT_VALIDATED
PLANNED
SCRIPTED
TTS_DONE
VISUAL_DONE
SUBTITLE_DONE
RENDERED
QC_PASSED
YOUTUBE_DONE
TIKTOK_DONE
DONE
```

---

# 32. IDEMPOTENCY

Masalah umum:

```text
Google Sheets Trigger
 -> workflow berjalan 2x
 -> video di-upload 2x
```

Solusi:

Sebelum upload, cek:

```text
youtube_video_id != empty
```

atau:

```text
publish_status == COMPLETE
```

Untuk TikTok:

```text
tiktok_publish_id != empty
```

Jangan ulang `Direct Post` jika publish ID sudah tersimpan dan status masih dapat dipantau.

---

# 33. FOLDER PER CONTENT_ID

Gunakan folder terisolasi.

```text
/data/media/{content_id}/
├── input/
├── planning/
├── script/
├── audio/
├── visuals/
├── subtitles/
├── render/
├── final/
└── logs/
```

Contoh:

```text
/data/media/EDU-0001/final/EDU-0001.mp4
```

Keuntungannya:

- retry aman;
- tidak bercampur dengan content lain;
- gampang debugging;
- gampang dibersihkan setelah publish.

---

# 34. ATURAN PROMPT AGAR KONTEN EDUKASI KONSISTEN

Buat satu system prompt brand yang tidak berubah setiap row.

Contoh:

```text
IDENTITAS CHANNEL
- edukasi Indonesia
- singkat
- jelas
- friendly
- tidak sok tahu
- tidak bertele-tele

GAYA
- hook cepat
- contoh konkret
- istilah sulit dijelaskan dengan bahasa sederhana
- satu video satu ide utama

AKURASI
- jangan mengarang angka/fakta
- jika source_notes kosong, jangan membuat klaim sangat spesifik yang memerlukan verifikasi
- bedakan fakta, contoh, dan analogi

SCRIPT
- natural saat dibacakan
- hindari paragraf panjang
- minim filler

VISUAL
- visual mendukung kalimat
- jangan menaruh caption panjang di gambar AI
- hindari watermark dan logo pihak ketiga yang tidak diperlukan
```

---

# 35. INPUT EXAMPLE

Row Sheet:

```text
content_id: EDU-0001
status: READY
topic: Kenapa langit berwarna biru?
angle: Jelaskan ke anak SMP dengan analogi sederhana
audience: Pelajar SMP
language: id-ID
duration_sec: 45
tone: santai dan membuat penasaran
cta: Follow untuk fakta sains berikutnya
source_notes: Rayleigh scattering; cahaya biru lebih kuat tersebar di atmosfer
visual_style: cinematic educational documentary
voice: id_ID
publish_youtube: TRUE
publish_tiktok: TRUE
```

---

# 36. CONTOH EXECUTION

AI Planner:

```json
{
  "hook": "Pernah kepikiran kenapa langit hampir selalu terlihat biru?",
  "core_message": "Cahaya biru lebih mudah tersebar oleh molekul di atmosfer.",
  "key_points": [
    "Cahaya Matahari sebenarnya terdiri dari banyak warna",
    "Atmosfer menyebarkan warna dengan kekuatan berbeda",
    "Cahaya biru lebih mudah tersebar"
  ]
}
```

AI Script:

```json
{
  "narration": "Pernah kepikiran kenapa langit terlihat biru?...",
  "estimated_duration_sec": 43
}
```

AI Visual Director:

```json
{
  "scenes": [
    {
      "scene_id": 1,
      "duration_sec": 4,
      "prompt": "vertical cinematic sky over tropical landscape...",
      "motion": "slow_zoom_in"
    },
    {
      "scene_id": 2,
      "duration_sec": 5,
      "prompt": "simple scientific visualization of sunlight entering Earth's atmosphere...",
      "motion": "slow_pan"
    }
  ]
}
```

---

# 37. OUTPUT AKHIR

File:

```text
/data/media/EDU-0001/final/EDU-0001.mp4
```

Metadata:

```text
title = Kenapa Langit Berwarna Biru?
description = ...
hashtags = #edukasi #sains #fakta
```

Platform:

```text
YouTube -> uploaded
TikTok -> posted / private depending on API audit state
```

Sheet:

```text
status = DONE
publish_status = COMPLETE
youtube_video_id = ...
tiktok_publish_id = ...
```

---

# 38. CHECKLIST SETUP HARI PERTAMA

## Hari 1 — Infrastruktur

```text
[ ] n8n Docker berjalan
[ ] volume /home/node/.n8n persisten
[ ] /data/media mounted
[ ] Ollama berjalan
[ ] n8n -> Ollama tersambung
[ ] FFmpeg ada di container n8n
[ ] ffprobe ada di container n8n
[ ] Piper aktif
[ ] voice Indonesia tersedia
[ ] Whisper aktif
[ ] ComfyUI aktif
[ ] Google credential tersambung
```

## Hari 2 — Workflow text only

```text
[ ] Google Sheets Trigger
[ ] Normalize
[ ] IF READY
[ ] Planner
[ ] Voice Script
[ ] Visual Director
[ ] Metadata
[ ] Update Sheet
```

Jangan lanjut ke video sebelum bagian ini stabil.

## Hari 3 — Voice

```text
[ ] Piper
[ ] WAV generated
[ ] Whisper
[ ] SRT generated
```

## Hari 4 — Visual

```text
[ ] ComfyUI API
[ ] 1 scene generated
[ ] 5–8 scene generated
[ ] images stored correctly
```

## Hari 5 — Render

```text
[ ] FFmpeg
[ ] 1080x1920
[ ] H.264
[ ] audio
[ ] subtitle
[ ] QC
```

## Hari 6 — YouTube

```text
[ ] OAuth
[ ] upload private test
[ ] metadata benar
[ ] URL tersimpan ke Sheet
```

## Hari 7 — TikTok

```text
[ ] TikTok developer app
[ ] Content Posting API
[ ] video.publish approval
[ ] OAuth token
[ ] creator_info
[ ] init
[ ] upload
[ ] status polling
```

---

# 39. PRIORITAS IMPLEMENTASI

Jangan membangun 25 node sekaligus.

Urutan paling aman:

### Fase 1 — INPUT

```text
Google Sheet -> n8n -> AI -> update Sheet
```

Target: script otomatis.

### Fase 2 — VOICE

```text
Google Sheet -> AI -> Piper -> WAV
```

Target: voice otomatis.

### Fase 3 — VISUAL

```text
AI Visual Director -> ComfyUI -> images
```

Target: visual otomatis.

### Fase 4 — RENDER

```text
images + WAV + SRT -> FFmpeg -> MP4
```

Target: video final otomatis.

### Fase 5 — YOUTUBE

```text
MP4 -> YouTube API -> URL -> Sheet
```

Target: public/private test upload.

### Fase 6 — TIKTOK

```text
MP4 -> TikTok API -> publish status -> Sheet
```

Target: full automation sesuai status approval API.

---

# 40. DEFINISI “100% OTOMATIS”

Dengan rancangan ini, operasi manual normal cukup:

```text
1. Isi row Google Sheet
2. Ubah status menjadi READY
```

Setelah itu:

```text
Generate idea structure     = AUTOMATIC
Generate script             = AUTOMATIC
Generate visual prompts     = AUTOMATIC
Generate voice              = AUTOMATIC
Generate visuals            = AUTOMATIC
Generate subtitles          = AUTOMATIC
Render video                = AUTOMATIC
QC                          = AUTOMATIC
Upload YouTube              = AUTOMATIC
Publish TikTok              = AUTOMATIC* 
Update tracking             = AUTOMATIC
Retry failed stages         = AUTOMATIC
```

`*` TikTok Direct Post publik bergantung pada persetujuan/otorisasi platform dan status audit aplikasi. Dokumentasi TikTok menyatakan unaudited clients dibatasi ke private viewing mode untuk Direct Post. https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post

---

# 41. MODEL BIAYA

## Bisa dibuat tanpa biaya API bulanan

Untuk pipeline lokal:

```text
n8n self-hosted       -> gratis
Ollama                -> lokal
Piper                 -> lokal
Whisper               -> lokal
ComfyUI               -> lokal
FFmpeg                -> lokal
```

Yang tetap membutuhkan resource:

```text
CPU / RAM / GPU
storage
listrik
internet
Google/TikTok platform account + API configuration
```

Jadi istilah yang tepat adalah **zero API subscription / local-first**, bukan “tanpa biaya sama sekali”.

---

# 42. RISIKO UTAMA DAN SOLUSI

| Risiko | Solusi |
|---|---|
| LLM output bukan JSON | strict JSON schema + validation node |
| AI mengarang fakta | source_notes + prompt accuracy + optional fact-check stage |
| TTS salah pengucapan | normalisasi text + dictionary pengecualian |
| Visual tidak sesuai script | Visual Director terpisah |
| Render gagal | ffprobe QC + retry stage |
| Upload ganda | idempotency check |
| TikTok public gagal | cek audit/scope + fallback draft |
| Docker tidak melihat file | volume mount + absolute path |
| Execute Command gagal | install ffmpeg di container n8n |
| Workflow terlalu besar | pecah menjadi sub-workflow |
| GPU penuh | queue visual generation + batch size 1 |

---

# 43. SECURITY

Jangan taruh secret di Google Sheet.

Gunakan:

```text
n8n Credentials
Environment variables
Docker secrets (bila diperlukan)
OAuth credential store
```

Token yang sensitif:

```text
TIKTOK_ACCESS_TOKEN
TIKTOK_REFRESH_TOKEN
GOOGLE_OAUTH
```

Jangan:

```text
API key di prompt
API key di Code node
API key di spreadsheet
API key di log
```

---

# 44. CLEANUP JOB

Buat workflow mingguan untuk membersihkan file lama.

Contoh rule:

```text
DONE + older than 14 days
```

Pindahkan:

```text
final/*.mp4
visuals/*.png
audio/*.wav
```

ke archive atau hapus sesuai kebijakan.

Jangan menghapus sebelum:

```text
publish_status == COMPLETE
```

---

# 45. ROADMAP LANJUTAN

Setelah MVP berjalan:

```text
V1
Google Sheet -> AI -> Voice -> Visual -> Render -> YT/TikTok

V2
Scheduling otomatis
Content calendar
Batch generation
Analytics logging

V3
Auto topic research
Source retrieval
Fact checking
Trend detection

V4
A/B hook generation
Multiple voice styles
Multiple visual styles
Automatic republishing

V5
Post analytics -> AI feedback -> content strategy
```

---

# 46. REKOMENDASI FINAL UNTUK PROJECT INI

**Jangan memulai dari “AI video generator”.** Mulailah dari pipeline yang bisa menghasilkan satu video lengkap secara konsisten.

Stack MVP yang disarankan:

```text
Google Sheets
   ↓
n8n
   ↓
Ollama
   ├── Content Planner
   ├── Voice Script
   ├── Visual Director
   └── Social Metadata
   ↓
Piper
   ↓
Faster-Whisper
   ↓
ComfyUI (IMAGE_MOTION)
   ↓
FFmpeg
   ↓
QC
   ├── YouTube Upload
   └── TikTok Direct Post
   ↓
Google Sheets LOG
```

Setelah sistem ini stabil, barulah:

```text
IMAGE_MOTION
      ↓
VIDEO_AI
```

diganti pada satu tahap tanpa mengubah seluruh workflow.

---

# 47. HASIL AKHIR YANG HARUS TERLIHAT DI WORKFLOW N8N

Secara visual, workflow utama sebaiknya tersusun kiri → kanan seperti ini:

```text
[INPUT]
Google Sheets Trigger
      ↓
Normalize Input
      ↓
Validate READY
      ↓
Idempotency Check

[EXECUTION — AI]
Content Planner
      ↓
Voice Script
      ↓
Visual Director
      ↓
Social Metadata

[EXECUTION — MEDIA]
Piper TTS
      ↓
Whisper Subtitle
      ↓
ComfyUI Visuals
      ↓
FFmpeg Render
      ↓
FFprobe QC

[OUTPUT — PUBLISH]
YouTube Upload
      ↓
TikTok Direct Post
      ↓
Update Sheet

[OBSERVABILITY]
Error Handler
      ↓
RUN_LOG
      ↓
Retry Workflow
```

---

# 48. SUMBER TEKNIS YANG PERLU DISIMPAN

- n8n Google Sheets Trigger: https://docs.n8n.io/integrations/builtin/trigger-nodes/n8n-nodes-base.googlesheetstrigger
- n8n Read/Write Files from Disk: https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.readwritefile
- n8n Execute Command: https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.executecommand
- n8n Loop Over Items: https://docs.n8n.io/flow-logic/looping/
- n8n YouTube node: https://docs.n8n.io/integrations/builtin/app-nodes/n8n-nodes-base.youtube
- Ollama + n8n: https://github.com/ollama/ollama/blob/main/docs/integrations/n8n.mdx
- Piper voices: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md
- Piper HTTP API: https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_HTTP.md
- Faster-Whisper: https://github.com/SYSTRAN/faster-whisper
- ComfyUI API example: https://github.com/Comfy-Org/ComfyUI/blob/master/script_examples/basic_api_example.py
- YouTube API upload: https://developers.google.com/youtube/v3/guides/uploading_a_video
- YouTube Data API quota: https://developers.google.com/youtube/v3/getting-started
- YouTube Shorts: https://support.google.com/youtube/answer/15424877
- TikTok Content Posting API: https://developers.tiktok.com/products/content-posting-api
- TikTok Direct Post: https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post
- TikTok Upload: https://developers.tiktok.com/docs/en/content-posting-api-reference-upload-video

---

# 49. FIRST TARGET: SATU VIDEO DARI SATU ROW

Definisi MVP selesai apabila kondisi berikut benar:

```text
[✓] User mengisi 1 row
[✓] status = READY
[✓] n8n trigger otomatis
[✓] script dibuat
[✓] voice dibuat
[✓] visual dibuat
[✓] subtitle dibuat
[✓] MP4 9:16 dibuat
[✓] QC lolos
[✓] YouTube test upload berhasil
[✓] TikTok API test berhasil sesuai authorization state
[✓] Sheet ter-update
```

Jangan menambahkan analytics, trend scraping, multi-channel, atau AI video berat sebelum target ini berhasil.

---

## Penutup

Arsitektur ini sengaja membuat **Sheet sebagai satu-satunya titik input manual**, sedangkan seluruh proses setelah `READY` adalah pipeline otomatis yang dapat diulang, diperbaiki, dan diperluas. Dengan pendekatan local-first, biaya penggunaan model AI tidak menjadi biaya per-eksekusi API; trade-off-nya berpindah ke kemampuan hardware lokal.

Untuk tahap pertama, target praktisnya adalah **1 row → 1 video jadi → 1 upload YouTube → 1 TikTok publish/draft sesuai status API → 1 row log lengkap**. Setelah jalur ini stabil, pengembangan berikutnya dapat dilakukan tanpa mengubah struktur INPUT / EXECUTION / OUTPUT.
