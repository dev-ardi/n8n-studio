# GOOGLE SHEETS `CONTENT_QUEUE` AUDIT REPORT — CIMOSPHERE AI VIDEO FACTORY

**Audit Date:** 2026-11-06  
**Spreadsheet Title:** `CONTENT-FACTORY`  
**Worksheets Found:** `CONTENT_QUEUE`, `SETTINGS`, `RUN_LOG`

---

## 1. Audit Summary

The live Google Spreadsheet (`CONTENT-FACTORY`) was inspected using the authorized OAuth2 credential (`Google Sheets account`, ID `RnTtrDcMjoOgIpkL`).

- **Baseline Schema (Columns 1–40):** All 40 expected baseline columns (`content_id` through `updated_at`) were present in exact order with no typos or duplicate headers.
- **Existing Data Rows:** 1 existing content row was present (`Row 2`: `content_id = EDU-0001`, `status = DRAFT`, `topic = "Kenapa langit berwarna biru?"`, `audience = "Pelajar SMP"`). This row was preserved untouched.
- **Missing Cimosphere Review & Drive Lifecycle Columns:** The 9 additional columns required for Google Drive review workflow and Telegram notification tracking were missing and have been appended non-destructively at the end of Row 1 (`Columns 41–49`, `AO1:AW1`).

---

## 2. Before vs. After Header Comparison

### Before Audit (40 Columns — `A1:AN1`)

| Col # | Header Name | Status |
|---|---|---|
| 1–10 | `content_id`, `status`, `topic`, `angle`, `audience`, `language`, `duration_sec`, `tone`, `cta`, `source_notes` | Present (Preserved) |
| 11–20 | `visual_style`, `voice`, `publish_at`, `publish_youtube`, `publish_tiktok`, `title_override`, `description_override`, `hashtags_override`, `retry_stage`, `hook` | Present (Preserved) |
| 21–30 | `script_voice`, `scene_plan_json`, `visual_prompts_json`, `title_generated`, `description_generated`, `hashtags_generated`, `audio_path`, `subtitle_path`, `video_path`, `youtube_video_id` | Present (Preserved) |
| 31–40 | `youtube_url`, `tiktok_publish_id`, `tiktok_status`, `render_status`, `youtube_status`, `publish_status`, `error_stage`, `error_message`, `created_at`, `updated_at` | Present (Preserved) |

### Appended Columns (Columns 41–49 — `AO1:AW1`)

| Col # | Column Letter | Header Name | Purpose |
|---|---|---|---|
| 41 | `AO` | `approval_status` | Tracks manual review state (`PENDING_REVIEW`, `APPROVED`, `REJECTED`) |
| 42 | `AP` | `drive_folder_id` | Google Drive folder ID for the per-content review package (`CIM-xxx`) |
| 43 | `AQ` | `drive_file_id` | Google Drive file ID of the uploaded `final_video.mp4` |
| 44 | `AR` | `drive_video_url` | Direct Google Drive `webViewLink` returned to Telegram for review |
| 45 | `AS` | `regenerate_instruction` | Optional reviewer notes when requesting regeneration |
| 46 | `AT` | `approved_at` | ISO-8601 timestamp when manual review approves the video |
| 47 | `AU` | `uploaded_at` | ISO-8601 timestamp when `final_video.mp4` finished uploading to Drive |
| 48 | `AV` | `cleanup_status` | Tracks local artifact retention (`KEPT_LOCAL` during MVP) |
| 49 | `AW` | `telegram_message_id` | Tracks the originating Telegram user/chat/message reference |

---

## 3. Status Lifecycle Compatibility

The workflow supports both existing draft rows (`DRAFT`) and the Cimosphere MVP status lifecycle:

```text
DRAFT -> QUEUED -> GENERATING -> RENDERING -> REVIEW_PENDING -> APPROVED / REJECTED / REGENERATING / FAILED
```

- Existing `EDU-0001` (`status = DRAFT`) remains untouched.
- For the MVP, `REVIEW_PENDING` is the terminal success status once the rendered MP4, script, thumbnail, and metadata have been uploaded to Google Drive `REVIEW/` (`15skgUfvAXFah-wo3LEGQKagbbwe-MylG`).
- Automatic publishing to YouTube and TikTok is disabled (`PUBLISHING_ENABLED=false`, `YOUTUBE_ENABLED=false`, `TIKTOK_ENABLED=false`).

