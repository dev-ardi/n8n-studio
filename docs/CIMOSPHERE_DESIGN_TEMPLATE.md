# Cimosphere Video Design Template & Motion System (9:16)

> **Source References:** `./video-editor/reference/video-content-reference-1.mp4` .. `4.mp4`  
> **Compatible Render Engines:** **HeyGen HyperFrames** (`HTML + CSS + GSAP`, `30 FPS`), **Remotion** (`React`), dan **OpenMotion** (`openmotion-director` / `openmotion-template-to-video`).  
> **Canvas Specification:** `1080 × 1920` (9:16 Vertical), `30 FPS`, `H.264` (`yuv420p`), `AAC 128–192k`, `60–120 detik`.

---

## 1. Master Safe-Zone Grid (`1080 × 1920`)

Untuk memastikan **CTA**, **subtitle**, **karakter Cimosphere**, dan **motion grafik/gambar hasil generate** tidak pernah terpotong oleh antarmuka TikTok, YouTube Shorts, maupun Instagram Reels, seluruh komposisi wajib mengikuti 6 zona koordinat berikut:

```text
+------------------------------------------------------------------+ y = 0
|  [TOP SYSTEM SAFE MARGIN — 56px]                                 |
+------------------------------------------------------------------+ y = 56
|  ZONE 1: TOP NAVIGATION / PROGRESS CHIPS / FORMULA HEADER        |
|  x: 48..1032 | y: 56..165 (h = 109px)                            |
+------------------------------------------------------------------+ y = 175
|  ZONE 2: HEADLINE / EQUATION / SECTION TITLE                     |
|  x: 52..1028 | y: 175..370 (h = 195px)                           |
+------------------------------------------------------------------+ y = 380
|  ZONE 3: GENERATED MOTION GRAPHIC / SVG / DIAGRAM / MEDIA STAGE  |
|  x: 52..1028 | y: 380..1080 (h = 700px)                          |
|  *Pada mode Blueprint Process/Character:                         |
|   - Kiri  (x: 48..388): Karakter Cimosphere + Bubble Awan        |
|   - Kanan (x: 416..1032): Stack Kartu Proses 1 -> 2 -> 3         |
+------------------------------------------------------------------+ y = 1100
|  ZONE 4: CIMOSPHERE CHARACTER + CLOUD SPEECH BUBBLE STAGE        |
|  x: 52..940* | y: 1100..1490 (h = 390px)                         |
|  (*Sisakan margin kanan >= 120px pada y: 950..1650 agar aman     |
|   dari tombol Like/Comment/Share TikTok & YouTube Shorts)        |
+------------------------------------------------------------------+ y = 1520
|  ZONE 5: FLOATING SUBTITLE / KEYWORD HIGHLIGHT PILL              |
|  x: 64..1016 | y: 1540..1720 (h = 180px)                         |
+------------------------------------------------------------------+ y = 1740
|  [BOTTOM PLATFORM UI SAFE MARGIN — 180px (TikTok/Shorts Desk.)]  |
+------------------------------------------------------------------+ y = 1920
```

---

## 2. 4 Archetype Desain (Diturunkan Langsung dari `./video-editor/reference/`)

| Archetype | Referensi Asal | Domain Topik | Latar & Grid | Tipografi | Warna Aksen & Highlight |
|---|---|---|---|---|---|
| **1. `editorial_concept_grid`** | `video-content-reference-1.mp4` | Produktivitas, Startup, Bisnis, Kebiasaan | Warm Paper `#F6F4EC → #EFECE2` + grid `48px` (`rgba(15,23,42,0.045)`) | Heading: `Georgia` Serif · Body: `Segoe UI/Inter` · Chip: `Consolas` | Indigo `#4F46E5`, Amber `#D97706`, Stabilo `#FDE047` |
| **2. `system_blueprint_explainer`** | `video-content-reference-2.mp4` | System Design, Arsitektur, Cloud, DevOps, Workflow | Crisp Blueprint `#F4F7FB → #EBF0F7` + grid `44px` (`rgba(59,130,246,0.075)`) | Heading/Body: `Segoe UI/Inter` Bold · Header: `Consolas` | Dark Slate `#0F172A`, Indigo `#4F46E5`, Stabilo `#FDE047` |
| **3. `hyperframes_manim_dark`** | `video-content-reference-3.mp4` & `4.mp4` | AI, Neural Network, Machine Learning, Matematika | Deep Space `#111827 → #070A10` + grid `56px` (`rgba(56,189,248,0.05)`) | Formula: `Georgia` Italic · Heading: Bold Serif/Sans | Cyan `#38BDF8`, Orange `#F97316`, Teal `#14B8A6`, Stabilo `#FACC15` |
| **4. `cosmic_science_explainer`** | `video-content-reference-3.mp4` & `4.mp4` | Sains, Astrofisika, Lubang Hitam, Fisika, Antariksa | Cosmic Nebula `#1E1B4B → #030509` + grid `60px` (`rgba(168,85,247,0.06)`) | Heading: `Segoe UI/Inter` Black · Formula: `Consolas` | Accretion Orange `#F97316`, Cyan `#38BDF8`, Gold `#FBBF24` |

---

## 3. Spesifikasi Penempatan Elemen Utama

### A. Penempatan Subtitle / Caption Pill (Zone 5)
- **Posisi:** `bottom: 190px` (`y: 1540..1720`), `left: 64px`, `right: 64px`, rata tengah (*centered pill*).
- **Gaya Referensi 1 & 2:**
  - Tema Terang (*Editorial / Blueprint*): background `#FFFFFF`, border `3px solid #0F172A`, `border-radius: 24px`, `box-shadow: 0 16px 38px rgba(0,0,0,0.22)`, teks `#0F172A` `34px` bold.
  - Tema Gelap (*Manim / Cosmic*): background `rgba(15,23,42,0.95)`, border `3px solid <accentPrimary>`, teks `#F8FAFC` `34px` bold.
- **Active Keyword Highlight:** 1–2 kata kunci aktif yang sedang diucapkan diberi blok stabilo kuning `#FDE047` (teks `#0F172A`, `padding: 2px 10px`, `border-radius: 8px`) dan bergerak mengikuti *cue timing* voice-over.
- **Aturan Keterbacaan:** Maksimal **6–8 kata per cue** (maksimal 2 baris) agar tidak menutupi karakter Cimosphere.

### B. Lokasi Karakter Cimosphere & Bubble Awan (Zone 4)
Seluruh pose memakai sprite PNG transparan di `assets/cimosphere/` (diduplikasi ke `services/video-worker/public/`):

| Mode Scene | Lokasi Karakter (`1080×1920`) | Ukuran Sprite | Lokasi Bubble Awan (`☁️`) | Pose & Ekspresi |
|---|---|---|---|---|
| **Bottom Banner** (`hero`, `diagram`, `comparison`, `timeline`, `data_viz`, `illustration`) | Kanan (`x: 640..940`) atau Kiri (`x: 52..352`), `y: 1120..1465` | `300 × 330 px` | Di sisi berlawanan karakter (`flex: 1`, `y: 1160..1420`) dengan badge ekspresi | `explain-pose-no-bg.png`, `pointing-pose-left-no-bg.png`, `pointing-pose-right-no-bg.png`, `confusing-pose-no-bg.png` |
| **Side-by-Side Left** (`process_scene` gaya Ref 2, `character_scene`) | Sisi Kiri (`x: 48..370, y: 540..1280`) | `310 × 370 px` | Tepat **di atas helm karakter** (`x: 48..370, y: 360..520`) dengan ekor panah menunjuk ke bawah | `explain-pose-no-bg.png`, `confusing-pose-no-bg.png`, `pointing-pose-right-no-bg.png` |
| **Side-by-Side Right** (`infographic_scene` gaya Ref 1) | Sisi Kanan Bawah (`x: 660..950, y: 960..1420`) | `280 × 340 px` | Di atas helm karakter atau terintegrasi di kartu ringkasan sebelah kiri | `pointing-pose-left-no-bg.png`, `idle-pose-no-bg.png` |
| **Conclusion & CTA** (`conclusion_scene`) | Tengah-Kanan Bawah (`x: 610..930, y: 1050..1460`) | `320 × 360 px` | Kartu ucapan penutup di sebelah kiri (`x: 52..590, y: 1100..1410`) | `shock-pose-no-bg.png` (ekspresi antusias / selebrasi) |
| **Full Visual / Kinetic Type** (`full_visual_scene`, `kinetic_typography_scene`) | **Disembunyikan (`visible: false`)** agar fokus penuh pada diagram matematika/tipografi | — | — | Karakter tidak wajib tampil di setiap scene (sesuai kaidah *OpenMotion Director*) |

- **Motion Karakter (GSAP / HyperFrames):**
  - *Entrance:* `fromTo({ opacity: 0, y: 36, scale: 0.92 }, { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: "back.out(1.4)" })`.
  - *Idle Breathing / Float:* Gerakan mengambang lembut `y: ±9px` & rotasi mikro `±1.8°` kontinu berbasis waktu timeline (100% *seekable*).
  - *Cloud Speech Bubble Pop:* Muncul `0.18s` setelah karakter masuk dengan `scale: 0.85 → 1` (`back.out(1.6)`).

### C. Penempatan Motion Gambar / SVG / Diagram Hasil Generate (Zone 3)
- **Area Stage Utama:** `x: 52..1028`, `y: 380..1080` (`976 × 700 px`, `border-radius: 28px`, rasio ideal `16:9` atau `960×540` di dalam kartu berbingkai).
- **Area Split (Blueprint Process / Character Scene):** `x: 416..1032`, `y: 260..1440` (3 kartu bernomor vertikal `1 → 2 → 3` dengan panah vertikal penghubung).
- **Koreografi Motion (Anti-Statis — Selaras HyperFrames & OpenMotion):**
  1. **SVG / Diagram Vektor:** Masuk dengan `scale: 0.94 → 1` + *progressive opacity/clip-path reveal* dari kiri ke kanan (`clipPath: inset(0 100% 0 0) → inset(0 0% 0 0)`), diikuti *slow cinematic push-in* (`scale: 1 → 1.035`) sepanjang durasi scene.
  2. **Kartu Proses / Perbandingan / Timeline:** Stagger terukur (`0.22s` antar item) agar penonton membaca berurutan seiring narasi suara.
  3. **Data Visualization Bars:** Lebar bar beranimasi dari `0% → target%` dengan kurva `power3.out` (`duration: 0.9s`), bukan langsung tampil penuh.
  4. **Transisi Antar Scene:** Cross-fade + micro-zoom (`0.35s`) sehingga tidak pernah ada *black frame*.

### D. Penempatan CTA (Call-To-Action) — Zone 6
1. **CTA Utama di Scene Penutup (`conclusion_scene`):**
   - Posisi: `x: 52..1028`, `y: 780..940` di dalam kartu kesimpulan utama.
   - Bentuk: Pill button kontras tinggi (`background: #FDE047` pada tema terang atau `#FFD54F` pada tema gelap, teks `#0F172A`, `font-size: 30px`, `font-weight: 900`, `border-radius: 22px`, ikon `🔔`).
   - Animasi GSAP: *Pulse attention* ringan (`scale: 1 → 1.03 → 1`, berulang setiap `1.4s`) setelah masuk di detik pertama scene penutup.
2. **Identitas Brand Persisten (Non-Intrusif):**
   - Badge `🚀 CIMOSPHERE` pada Zone 1 (`y: 56..115`) menjaga konsistensi merek tanpa mengganggu visual utama.

---

## 4. Integrasi Render Engine: HeyGen HyperFrames + Remotion + OpenMotion

- **Primary Engine (`RENDER_ENGINE=hyperframes`):**
  - [hyperframes-renderer.js](file:///c:/Disk_O/real-project/n8n-studio/services/video-worker/src/asset-engine/hyperframes-renderer.js) menghasilkan proyek HTML/CSS/GSAP (`index.html` + `assets/`) menggunakan atribut resmi HeyGen HyperFrames (`data-composition-id`, `data-start`, `data-duration`, `data-width="1080"`, `data-height="1920"`, `window.__timelines`, `gsap.timeline({ paused: true })`).
  - Merender video `30 FPS` deterministik via `npx hyperframes render --output ...` (headless Chrome + FFmpeg), lalu menggabungkan audio narasi Bahasa Indonesia (Google TTS / **OpenVoice v2 cloned voice** Anda + Ambient BGM) dan mengompresi hasil akhir ke `./video-editor/export/{content_id}_final.mp4`.
- **Fallback Engine (`RENDER_ENGINE=remotion`):**
  - Jika suatu job atau perangkat membutuhkan render cepat berbasis still-card Remotion, sistem otomatis dapat dialihkan atau melakukan fallback aman ke `CimosphereVideo.jsx`.
- **Sinergi dengan Skill OpenMotion (`.agents/skills/openmotion*`):**
  - Apabila Anda menggunakan agent **OpenMotion** (`openmotion-director`, `openmotion-recreate`, `openmotion-template-to-video`) untuk merancang atau menyunting film secara interaktif di OpenMotion Studio, seluruh koordinat zona, palet 4 archetype, serta aset pose Cimosphere di dokumen ini dan di skill [cimosphere-hyperframes-design](file:///c:/Disk_O/real-project/n8n-studio/.agents/skills/cimosphere-hyperframes-design/SKILL.md) dapat dipakai langsung sebagai standar produksi yang konsisten.
