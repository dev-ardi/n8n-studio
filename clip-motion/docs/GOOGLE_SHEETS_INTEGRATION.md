# Google Sheets Integration Guide (`clip-motion/docs/GOOGLE_SHEETS_INTEGRATION.md`)

## Two Separate Tracking Spreadsheets

### Spreadsheet A: `CIMOSPHERE — INTERACTIVE VIDEO PRODUCTION TRACKER`
- **Drive Parent:** `01_INTERACTIVE_VIDEO/`
- **Local Mirror:** `data/tracker_interactive_video.json` (plus 49-col legacy `data/content_queue_store.json`)
- **Worksheets:**
  1. `Video Production`: `Job ID`, `Project Name`, `Content Topic`, `Script Status`, `Asset Generation Status`, `Voice Generation Status`, `Rendering Status`, `Upload Status`, `Final Video URL`, `Local Export Path`, `Duration`, `Created At`, `Completed At`, `Error Message`
  2. `Workflow Logs`: `Execution ID`, `Job ID`, `Workflow Name`, `Execution Status`, `Start Time`, `End Time`, `Error Details`, `Retry Count`

### Spreadsheet B: `CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER`
- **Drive Parent:** `02_CLIP_MOTION/`
- **Local Mirror:** `data/tracker_clip_motion.json`
- **Worksheets:**
  1. `Clip Jobs`: `Job ID`, `Source URL`, `Platform`, `Original Title`, `Source Duration`, `Job Status`, `Total Candidates`, `Selected Clips`, `Rendering Status`, `Upload Status`, `Google Drive Folder URL`, `Created At`, `Completed At`, `Error Message`
  2. `Highlight Analysis`: `Job ID`, `Candidate ID`, `Start Timestamp`, `End Timestamp`, `Duration`, `Hook Score`, `Emotional Impact`, `Information Value`, `Story Completeness`, `Curiosity Gap`, `Visual Potential`, `Overall Score`, `Reasoning`, `Selection Status`
  3. `Clip Performance & Feedback`: `Job ID`, `Clip ID`, `Clip URL`, `Design Preset`, `User Approval`, `User Feedback`, `Platform`, `Views`, `Likes`, `Comments`, `Shares`, `Engagement Rate`, `Performance Notes`
  4. `Workflow Logs`: `Execution ID`, `Job ID`, `Workflow Name`, `Execution Status`, `Start Time`, `End Time`, `Error Details`, `Retry Count`

## Upsert Behavior
All updates match by primary identifier (`Job ID`, `Candidate ID`, or `Clip ID`) so status changes update the existing row in place without creating duplicate rows.
