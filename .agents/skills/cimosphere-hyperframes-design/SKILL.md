---
name: cimosphere-hyperframes-design
description: Design template and motion-choreography specification for Cimosphere 9:16 educational videos derived from ./video-editor/reference/ (1-4), enforcing exact placement of CTA, active-highlight subtitles, Cimosphere character poses with cloud speech bubbles, and generated SVG/diagram motion graphics for both HeyGen HyperFrames and OpenMotion workflows.
version: 1.0.0
---

# Cimosphere HyperFrames & OpenMotion Design Template Skill

Gunakan skill ini setiap kali merancang, meng-generate, atau menyunting video vertikal 9:16 (`1080×1920`, `30 FPS`) untuk **Cimosphere** — baik melalui pipeline **HeyGen HyperFrames (`services/video-worker`)**, **Remotion**, maupun **OpenMotion (`openmotion-director` / `openmotion-template-to-video` / `openmotion-recreate`)**.

## 1. Visual Archetypes (Derived from `./video-editor/reference/`)

Pilih tepat 1 archetype utama berdasarkan topik (jangan mencampur palet terang & gelap secara acak dalam satu video):

1. **`editorial_concept_grid`** *(Referensi: `video-content-reference-1.mp4`)* — Produktivitas, Startup, Bisnis, Kebiasaan.
   - Canvas: Warm Paper `#F6F4EC → #EFECE2` + grid `48px` (`rgba(15,23,42,0.045)`).
   - Header: 5 chip progres horizontal di `y: 56..118` dengan titik merah aktif (`#EF4444`).
2. **`system_blueprint_explainer`** *(Referensi: `video-content-reference-2.mp4`)* — System Design, Arsitektur, Cloud, DevOps.
   - Canvas: Crisp Blueprint `#F4F7FB → #EBF0F7` + grid `44px` (`rgba(59,130,246,0.075)`).
   - Header: Bar `⊞ CIMOSPHERE 101 | <SECTION> | 0X/0Y` + baris tag konsep di bawahnya.
3. **`hyperframes_manim_dark`** *(Referensi: `video-content-reference-3.mp4` & `4.mp4`)* — AI, Neural Network, Algoritma, Matematika.
   - Canvas: Deep Math Dark `#111827 → #070A10` + grid `56px` (`rgba(56,189,248,0.05)`).
   - Header: Badge `🚀 CIMOSPHERE` + rumus/persamaan menyala di `y: 175..240`.
4. **`cosmic_science_explainer`** *(Referensi: `video-content-reference-3.mp4` & `4.mp4`)* — Sains, Astrofisika, Lubang Hitam, Antariksa.
   - Canvas: Cosmic Nebula `#1E1B4B → #030509` + aksen `#F97316` & `#38BDF8`.

## 2. Exact Layout Zones (`1080 × 1920` Vertical Safe Zones)

Wajib mematuhi batas koordinat berikut agar aman dari antarmuka TikTok, YouTube Shorts, dan Reels:

- **Zone 1 — Top Navigation & Progress:** `x: 48..1032, y: 56..165`.
- **Zone 2 — Headline / Formula:** `x: 52..1028, y: 175..370`.
- **Zone 3 — Generated Motion Graphic / SVG / Diagram Stage:**
  - Full-width stage: `x: 52..1028, y: 380..1080` (`976×700`, `border-radius: 28px`).
  - Split Process / Blueprint stage: Kanan `x: 416..1032, y: 260..1440` (3 kartu bernomor `1 → 2 → 3` dengan panah vertikal).
- **Zone 4 — Cimosphere Character + Cloud Speech Bubble (`☁️`):**
  - **Bottom Banner Mode:** Karakter di `x: 640..940` (kanan) atau `x: 52..352` (kiri), `y: 1120..1465` (`300×330 px`). Bubble awan mengisi sisi berlawanan (`y: 1160..1420`).
  - **Side-by-Side Left Mode (`process_scene` / `character_scene`):** Karakter di `x: 48..370, y: 540..1280` (`310×370 px`) dengan bubble awan di atas helm (`y: 360..520`).
  - **Side-by-Side Right Mode (`infographic_scene`):** Karakter di `x: 660..950, y: 960..1420` (`280×340 px`).
  - **Safe Right Margin:** Hindari teks/CTA penting di `x > 940` pada `y: 950..1650` (area tombol Like/Comment/Share).
  - **Character Sprites (`assets/cimosphere/`):** Gunakan hanya sprite transparan (`explain-pose-no-bg.png`, `pointing-pose-left-no-bg.png`, `pointing-pose-right-no-bg.png`, `confusing-pose-no-bg.png`, `shock-pose-no-bg.png`, `idle-pose-no-bg.png`, `cimosphere-no-bg.png`, `cimosphere-dark-no-bg.png`). Jangan tampilkan karakter di `full_visual_scene` atau `kinetic_typography_scene` bila tidak relevan secara naratif.
- **Zone 5 — Subtitle / Active Keyword Highlight Pill:**
  - Posisi: `x: 64..1016, y: 1540..1720` (`bottom: 190px`, di atas batas aman `180px` UI bawah).
  - Format: Pill box (`border-radius: 24px`, font `34px` bold, maks 6–8 kata per cue) dengan blok stabilo `#FDE047` (teks `#0F172A`) pada 1–2 kata kunci aktif yang sedang diucapkan.
- **Zone 6 — CTA Banner (`conclusion_scene`):**
  - Posisi: `x: 52..1028, y: 780..940` di dalam kartu kesimpulan, background kontras tinggi `#FDE047` / `#FFD54F`, teks `#0F172A` `30px` bold dengan ikon `🔔`, dipasangkan dengan pose selebrasi `shock-pose-no-bg.png` di `y: 1050..1460`.

## 3. Motion Choreography Rules (HyperFrames GSAP & OpenMotion Craft)

- **HeyGen HyperFrames Structure:**
  - Root: `<div id="root" data-composition-id="cimosphere" data-start="0" data-duration="<totalSec>" data-width="1080" data-height="1920">`.
  - Setiap scene memakai `class="clip"` dengan `data-start` & `data-duration` yang sinkron dengan durasi narasi, dikendalikan oleh `gsap.timeline({ paused: true })` yang didaftarkan ke `window.__timelines.cimosphere`.
- **Purposeful Motion (Selaras `openmotion-director`):**
  - Diagram/SVG: `clipPath` reveal kiri-ke-kanan + slow push-in (`scale: 1 → 1.035`).
  - Kartu proses/perbandingan: stagger `0.22s` mengikuti urutan penjelasan narasi.
  - Grafik batang (`data_visualization_scene`): animasi lebar `0% → target%` (`power3.out`).
  - Karakter Cimosphere: *entrance* `back.out(1.4)` + *floating breathing* kontinu `y: ±9px` + *speech bubble pop* (`+0.18s`).
  - CTA penutup: animasi *gentle pulse* `scale: 1 → 1.03 → 1` untuk menarik perhatian akhir.
  - Tanpa *black frames* antar scene (gunakan transisi cross-fade + micro-zoom `0.35s`).

## 4. Reference Documentation

Lihat panduan koordinat dan spesifikasi lengkap di [docs/CIMOSPHERE_DESIGN_TEMPLATE.md](file:///c:/Disk_O/real-project/n8n-studio/docs/CIMOSPHERE_DESIGN_TEMPLATE.md).
