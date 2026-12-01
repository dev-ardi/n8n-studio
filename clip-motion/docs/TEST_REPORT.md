# End-to-End Test Report — Part 11 Verification (`clip-motion/docs/TEST_REPORT.md`)

> **Test Runner:** [`clip-motion/tests/run_part11_tests.js`](file:///c:/Disk_O/real-project/n8n-studio/clip-motion/tests/run_part11_tests.js)  
> **Results JSON:** [`clip-motion/tests/part11_test_results.json`](file:///c:/Disk_O/real-project/n8n-studio/clip-motion/tests/part11_test_results.json)  
> **Summary:** **7 / 7 Tests Passed (`test_a: true, test_b: true, test_c: true, test_d: true, test_e: true, test_f: true, test_g: true`)**

---

## Test A — Animation Video from Telegram Prompt (`PASSED`)
- **Prompt:** `"Buatkan video animasi edukasi tentang gravitasi dengan latar luar angkasa."`
- **Intent & Brief:** Detected `interactive-video` (`video-motion`), allocated `CIM-006`.
- **Contextual SVG Generation:** Generated `6` distinct, domain-specific space/gravity SVGs (`buildGravityEarthAppleSvg`, `buildPlanetaryOrbitSvg`, `buildGravityMassComparisonSvg`, `buildSpacetimeGravityWellSvg`) in `video-motion/assets/generated/`.
- **Google Drive Verified Upload:** Uploaded to `01_INTERACTIVE_VIDEO/FINAL_EXPORTS/` (`file_id: 1Sf04rZglCTGRpf28ADqQKr1lr5DbtNqE`, https://drive.google.com/file/d/1Sf04rZglCTGRpf28ADqQKr1lr5DbtNqE/view?usp=drivesdk).
- **Post-Upload Cleanup:** `local_cleaned_after_verified_upload: true` (logged in `shared/logging/cleanup.log`).

## Test B — Animation Video from `CONTENT-FACTORY` (`PASSED`)
- **Row Selected:** Row `2` (`content_id: EDU-0001`, Topic: `"Kenapa langit berwarna biru?"`).
- **Script Integrity:** Preserved row topic and script without swapping or overwriting.
- **Google Drive Verified Upload:** Uploaded to `01_INTERACTIVE_VIDEO/FINAL_EXPORTS/` (`file_id: 1e3al_KxHkZbLYxgvqLhIqc-ynIOvW4Tp`, https://drive.google.com/file/d/1e3al_KxHkZbLYxgvqLhIqc-ynIOvW4Tp/view?usp=drivesdk).

## Test C — Clip from YouTube URL / 5 Clips Batch (`PASSED`)
- **Prompt:** Requesting `5 clips` from video source (`CLIP-003`).
- **Results:** `selected_clips_count: 5`, `rendered_clips_count: 5`, 4-part storytelling structure (`intro_hook`, `context_transition`, `main_clip_range_sec`, `conclusion_cta`) + background music (`education_bgm.wav` ducked at `-18 dB`) + 10/10 QC checks passed.
- **Google Drive Verified Upload:** https://drive.google.com/drive/folders/1pMR_Of17jbzDRIBUtrp7KJczSGpRS7cu (`cleaned_after_verified_upload: true`).

## Test D — Clip from Telegram Video Attachment (`PASSED`)
- **Input:** Telegram video attachment (`CLIP-004`, `platform: "telegram_attachment"`).
- **Working Directory:** Stored in `clip-motion/downloads/CLIP-004/source.mp4`, verified via `ffprobe`, transcribed, rendered, passed 10/10 QC, and uploaded to Google Drive: https://drive.google.com/drive/folders/17H9HrugehxuBQDzLtnR3XnC7uGTXdfVK.

## Test E — Manual Timestamp Mode (`PASSED`)
- **Input:** `"Ambil bagian dari menit 00:05 sampai 00:20"` (`CLIP-005`).
- **Results:** `mode: "manual_timestamp"`, cut exact range `start_sec: 5`, `end_sec: 20` (`duration_sec: 15`) without auto-replacing segments, passed QC, and uploaded to Google Drive: https://drive.google.com/drive/folders/1kJh2JqqduBTGidJybscmBgVuTlK7OS3X.

## Test F — Upload Failure Simulation (`PASSED`)
- **Simulation:** Triggered delivery on `CLIP-005` with `simulate_upload_failure: true`.
- **Results:** Job marked `status: "upload_failed"`, `drive_uploaded: false`, and local exported MP4 was **preserved intact** (`local_file_preserved_on_failure: true`), then recovered via upload-only retry without re-rendering (`recovered_on_retry_without_rerender: true`).

## Test G — Pipeline Isolation (`PASSED`)
- Verified distinct Job IDs (`CIM-006` vs `CLIP-003`), isolated workspaces (`video-motion/` vs `clip-motion/`), distinct Google Drive folders (`1Z36GWTXqMvRI7ERyMT-fKsKLGCRboUM9` vs `1iNgFGPMTt8RWwtnmiWiBpFD6QXAknqb2`), distinct Google Spreadsheets (`1xfpBEHd0oAlC4ZIbFJvaOxRs2v2CgArPeiJrRP0SEck` vs `19KDxEnmOQKQ4RSZpr5TrsRfT6YNe3PpptFJ6xCOfYuI`), and permanent removal of legacy `video-editor/`.
