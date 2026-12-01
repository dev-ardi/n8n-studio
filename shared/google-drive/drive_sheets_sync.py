#!/usr/bin/env python3
"""
Cimosphere AI Content Studio — Shared Google Drive & Google Sheets Manager (`drive_sheets_sync.py`).
Handles:
  1. `provision` — Creates or resolves the non-duplicated Google Drive folder hierarchy:
     CIMOSPHERE AI CONTENT STUDIO/
       ├── 01_INTERACTIVE_VIDEO/ (FINAL_EXPORTS, PREVIEWS, PROJECT_ASSETS, METADATA, ARCHIVE)
       ├── 02_CLIP_MOTION/ (SOURCE_REFERENCES, FINAL_CLIPS, PREVIEWS, TRANSCRIPTS, HIGHLIGHT_ANALYSIS, METADATA, ARCHIVE)
       └── 03_PROJECT_REPORTS/ (WORKFLOW_LOGS, EXECUTION_REPORTS)
     And creates/resolves the two separate Google Spreadsheets:
       - Spreadsheet A: CIMOSPHERE — INTERACTIVE VIDEO PRODUCTION TRACKER
       - Spreadsheet B: CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER
     Persisting every folder ID and spreadsheet ID into `clip-motion/config/google-drive.config.json`.
  2. `upload-interactive` — Uploads Interactive Video final MP4 (`CIM-005_final.mp4`), preview, and metadata
     into `01_INTERACTIVE_VIDEO/FINAL_EXPORTS/` & `METADATA/`, verifies file size/ID, and upserts Spreadsheet A.
  3. `upload-clip-job` — Creates `02_CLIP_MOTION/FINAL_CLIPS/{JOB_ID}/`, uploads `clip_01.mp4..clip_NN.mp4` +
     `metadata.json`, uploads transcript & highlight analysis to their respective subfolders, and upserts Spreadsheet B.
  4. `upsert-sheet` — Upserts rows by Job ID in Spreadsheet A or Spreadsheet B (plus local tracker mirror).

Never logs or prints secrets.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
CONFIG_PATH = ROOT_DIR / "clip-motion" / "config" / "google-drive.config.json"
DATA_DIR = ROOT_DIR / "data"
TRACKER_A_LOCAL = DATA_DIR / "tracker_interactive_video.json"
TRACKER_B_LOCAL = DATA_DIR / "tracker_clip_motion.json"
PENDING_UPLOADS_PATH = DATA_DIR / "pending_drive_uploads.json"

DATA_DIR.mkdir(parents=True, exist_ok=True)

SPREADSHEET_A_SHEETS = {
    "Video Production": [
        "Job ID", "Project Name", "Content Topic", "Script Status",
        "Asset Generation Status", "Voice Generation Status", "Rendering Status",
        "Upload Status", "Final Video URL", "Local Export Path", "Duration",
        "Created At", "Completed At", "Error Message"
    ],
    "Workflow Logs": [
        "Execution ID", "Job ID", "Workflow Name", "Execution Status",
        "Start Time", "End Time", "Error Details", "Retry Count"
    ],
}

SPREADSHEET_B_SHEETS = {
    "Clip Jobs": [
        "Job ID", "Source URL", "Platform", "Original Title", "Source Duration",
        "Job Status", "Total Candidates", "Selected Clips", "Rendering Status",
        "Upload Status", "Google Drive Folder URL", "Created At", "Completed At", "Error Message"
    ],
    "Highlight Analysis": [
        "Job ID", "Candidate ID", "Start Timestamp", "End Timestamp", "Duration",
        "Hook Score", "Emotional Impact", "Information Value", "Story Completeness",
        "Curiosity Gap", "Visual Potential", "Overall Score", "Reasoning", "Selection Status"
    ],
    "Clip Performance & Feedback": [
        "Job ID", "Clip ID", "Clip URL", "Design Preset", "User Approval",
        "User Feedback", "Platform", "Views", "Likes", "Comments", "Shares",
        "Engagement Rate", "Performance Notes"
    ],
    "Workflow Logs": [
        "Execution ID", "Job ID", "Workflow Name", "Execution Status",
        "Start Time", "End Time", "Error Details", "Retry Count"
    ],
}


def load_drive_config() -> dict:
    if CONFIG_PATH.is_file():
        return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    return {}


def save_drive_config(cfg: dict) -> None:
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(cfg, indent=2, ensure_ascii=False), encoding="utf-8")


def refresh_access_token(auth_cfg: dict) -> str:
    client_id = (auth_cfg.get("clientId") or os.environ.get("GOOGLE_CLIENT_ID") or "").strip()
    client_secret = (auth_cfg.get("clientSecret") or os.environ.get("GOOGLE_CLIENT_SECRET") or "").strip()
    refresh_token = (auth_cfg.get("refreshToken") or os.environ.get("GOOGLE_REFRESH_TOKEN") or "").strip()
    if not (client_id and client_secret and refresh_token):
        raise RuntimeError("OAUTH_MISSING: Missing Google OAuth clientId, clientSecret, or refreshToken.")

    req = urllib.request.Request(
        "https://oauth2.googleapis.com/token",
        data=urllib.parse.urlencode({
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        }).encode("utf-8"),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))["access_token"]


def gapi_request(method: str, url: str, access_token: str, body: dict = None, raw_bytes: bytes = None, content_type: str = "application/json", retries: int = 3) -> dict:
    delay = 1.5
    last_err = None
    for attempt in range(retries):
        try:
            payload = raw_bytes if raw_bytes is not None else (json.dumps(body).encode("utf-8") if body is not None else None)
            headers = {"Authorization": f"Bearer {access_token}"}
            if payload is not None:
                headers["Content-Type"] = content_type
            req = urllib.request.Request(url, data=payload, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=120) as resp:
                txt = resp.read().decode("utf-8", errors="replace")
                return json.loads(txt) if txt.strip() else {}
        except Exception as exc:
            last_err = exc
            if attempt < retries - 1:
                time.sleep(delay)
                delay *= 2.0
    raise last_err


def find_or_create_folder(access_token: str, name: str, parent_id: str = None, existing_id: str = None) -> dict:
    if existing_id:
        try:
            info = gapi_request(
                "GET",
                f"https://www.googleapis.com/drive/v3/files/{existing_id}?fields=id,name,webViewLink,trashed",
                access_token,
                retries=1,
            )
            if info.get("id") and not info.get("trashed"):
                return info
        except Exception:
            pass

    q_parts = [
        f"name = '{name.replace(chr(39), '')}'",
        "mimeType = 'application/vnd.google-apps.folder'",
        "trashed = false",
    ]
    if parent_id:
        q_parts.append(f"'{parent_id}' in parents")
    q = urllib.parse.quote(" and ".join(q_parts))
    res = gapi_request(
        "GET",
        f"https://www.googleapis.com/drive/v3/files?q={q}&fields=files(id,name,webViewLink)&pageSize=10",
        access_token,
    )
    files = res.get("files", [])
    if files:
        return files[0]

    body = {
        "name": name,
        "mimeType": "application/vnd.google-apps.folder",
    }
    if parent_id:
        body["parents"] = [parent_id]
    return gapi_request(
        "POST",
        "https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink",
        access_token,
        body=body,
    )


def find_or_create_spreadsheet(drive_token: str, sheets_token: str, title: str, parent_folder_id: str, sheets_spec: dict, existing_id: str = None) -> str:
    if existing_id:
        try:
            info = gapi_request(
                "GET",
                f"https://sheets.googleapis.com/v4/spreadsheets/{existing_id}?fields=spreadsheetId,sheets.properties.title",
                sheets_token,
                retries=1,
            )
            if info.get("spreadsheetId"):
                ensure_worksheets_and_headers(sheets_token, existing_id, info, sheets_spec)
                return existing_id
        except Exception:
            pass

    # Search Drive for existing spreadsheet by name
    q = urllib.parse.quote(
        f"name = '{title.replace(chr(39), '')}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false"
    )
    found = gapi_request(
        "GET",
        f"https://www.googleapis.com/drive/v3/files?q={q}&fields=files(id,name)&pageSize=5",
        drive_token,
    ).get("files", [])

    if found:
        sp_id = found[0]["id"]
        info = gapi_request(
            "GET",
            f"https://sheets.googleapis.com/v4/spreadsheets/{sp_id}?fields=spreadsheetId,sheets.properties.title",
            sheets_token,
        )
        ensure_worksheets_and_headers(sheets_token, sp_id, info, sheets_spec)
        return sp_id

    # Create new spreadsheet via Sheets API
    create_body = {
        "properties": {"title": title},
        "sheets": [{"properties": {"title": s_name}} for s_name in sheets_spec.keys()],
    }
    created = gapi_request(
        "POST",
        "https://sheets.googleapis.com/v4/spreadsheets",
        sheets_token,
        body=create_body,
    )
    sp_id = created["spreadsheetId"]

    # Move into parent_folder_id if provided (using full drive_token)
    if parent_folder_id:
        try:
            f_info = gapi_request(
                "GET",
                f"https://www.googleapis.com/drive/v3/files/{sp_id}?fields=parents",
                drive_token,
            )
            prev_parents = ",".join(f_info.get("parents", []))
            gapi_request(
                "PATCH",
                f"https://www.googleapis.com/drive/v3/files/{sp_id}?addParents={parent_folder_id}&removeParents={prev_parents}&fields=id,parents",
                drive_token,
                body={},
            )
        except Exception:
            pass

    ensure_worksheets_and_headers(sheets_token, sp_id, created, sheets_spec)
    return sp_id


def ensure_worksheets_and_headers(access_token: str, spreadsheet_id: str, sp_info: dict, sheets_spec: dict) -> None:
    existing_titles = {
        s.get("properties", {}).get("title")
        for s in sp_info.get("sheets", [])
    }
    add_reqs = []
    for s_name in sheets_spec.keys():
        if s_name not in existing_titles:
            add_reqs.append({"addSheet": {"properties": {"title": s_name}}})
    if add_reqs:
        gapi_request(
            "POST",
            f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}:batchUpdate",
            access_token,
            body={"requests": add_reqs},
        )

    for s_name, headers in sheets_spec.items():
        rng = urllib.parse.quote(f"'{s_name}'!A1:Z1")
        cur = gapi_request(
            "GET",
            f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/{rng}",
            access_token,
        )
        vals = cur.get("values", [])
        if not vals or not vals[0]:
            gapi_request(
                "PUT",
                f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/{rng}?valueInputOption=USER_ENTERED",
                access_token,
                body={"values": [headers]},
            )


def upload_verified_file(access_token: str, folder_id: str, file_path: Path, target_name: str, mime_type: str) -> dict:
    if not file_path.is_file():
        raise FileNotFoundError(f"File not found for upload: {file_path}")
    expected_size = file_path.stat().st_size

    q = urllib.parse.quote(
        f"'{folder_id}' in parents and name = '{target_name.replace(chr(39), '')}' and trashed = false"
    )
    existing = gapi_request(
        "GET",
        f"https://www.googleapis.com/drive/v3/files?q={q}&fields=files(id,name,size)",
        access_token,
    ).get("files", [])

    for old in existing:
        try:
            gapi_request("DELETE", f"https://www.googleapis.com/drive/v3/files/{old['id']}", access_token, retries=1)
        except Exception:
            pass

    boundary = "===CIMOSPHERE_STUDIO_BOUNDARY_2026==="
    meta_bytes = json.dumps({"name": target_name, "parents": [folder_id]}).encode("utf-8")
    file_bytes = file_path.read_bytes()
    body = (
        f"--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n".encode("utf-8")
        + meta_bytes
        + f"\r\n--{boundary}\r\nContent-Type: {mime_type}\r\n\r\n".encode("utf-8")
        + file_bytes
        + f"\r\n--{boundary}--\r\n".encode("utf-8")
    )

    uploaded = gapi_request(
        "POST",
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,webContentLink,size,parents",
        access_token,
        raw_bytes=body,
        content_type=f"multipart/related; boundary={boundary}",
        retries=3,
    )
    file_id = uploaded.get("id")
    if not file_id:
        raise RuntimeError(f"Upload verification failed for {target_name}: missing remote file_id")

    # Mandatory post-upload verification query against Drive API (AGENTS.md 1.3 & 3.8)
    verified = gapi_request(
        "GET",
        f"https://www.googleapis.com/drive/v3/files/{file_id}?fields=id,name,parents,size,trashed,webViewLink",
        access_token,
        retries=2,
    )
    remote_size = int(verified.get("size") or uploaded.get("size") or 0)
    parents = verified.get("parents") or uploaded.get("parents") or []
    if verified.get("trashed") or (folder_id and parents and folder_id not in parents):
        raise RuntimeError(f"Upload verification failed for {target_name}: parent folder mismatch or trashed")
    if expected_size > 0 and remote_size != expected_size:
        raise RuntimeError(f"Upload verification failed for {target_name}: expected {expected_size} bytes, got {remote_size}")
    uploaded["size"] = str(remote_size)
    uploaded["verified"] = True
    return uploaded


def upsert_local_tracker(tracker_path: Path, sheets_spec: dict, sheet_name: str, match_col: str, row_dict: dict) -> dict:
    if tracker_path.is_file():
        try:
            store = json.loads(tracker_path.read_text(encoding="utf-8"))
        except Exception:
            store = {}
    else:
        store = {}

    for s_name in sheets_spec.keys():
        if s_name not in store:
            store[s_name] = []

    headers = sheets_spec.get(sheet_name, list(row_dict.keys()))
    normalized = {h: str(row_dict.get(h, "")) for h in headers}
    rows = store.get(sheet_name, [])
    match_val = str(row_dict.get(match_col, "")).strip()

    updated = False
    if match_val:
        for i, existing in enumerate(rows):
            if str(existing.get(match_col, "")).strip() == match_val:
                merged = {**existing}
                for k, v in normalized.items():
                    if v != "" or k not in merged:
                        merged[k] = v
                rows[i] = merged
                normalized = merged
                updated = True
                break
    if not updated:
        rows.append(normalized)
    store[sheet_name] = rows
    tracker_path.write_text(json.dumps(store, indent=2, ensure_ascii=False), encoding="utf-8")
    return normalized


def upsert_google_sheet_row(access_token: str, spreadsheet_id: str, sheet_name: str, headers: list, match_col: str, row_dict: dict) -> None:
    rng = urllib.parse.quote(f"'{sheet_name}'!A1:Z500")
    res = gapi_request(
        "GET",
        f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/{rng}",
        access_token,
    )
    values = res.get("values", [])
    if not values:
        gapi_request(
            "PUT",
            f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/{urllib.parse.quote(f'{chr(39)}{sheet_name}{chr(39)}!A1')}?valueInputOption=USER_ENTERED",
            access_token,
            body={"values": [headers]},
        )
        values = [headers]

    match_idx = headers.index(match_col) if match_col in headers else 0
    match_val = str(row_dict.get(match_col, "")).strip()
    target_row_num = None
    existing_row = []

    if match_val:
        for idx, r in enumerate(values[1:], start=2):
            cell_val = str(r[match_idx]).strip() if len(r) > match_idx else ""
            if cell_val == match_val:
                target_row_num = idx
                existing_row = r
                break

    row_values = []
    for i, h in enumerate(headers):
        new_v = row_dict.get(h, "")
        old_v = existing_row[i] if i < len(existing_row) else ""
        row_values.append(str(new_v if (new_v is not None and str(new_v) != "") else old_v))

    if target_row_num:
        upd_rng = urllib.parse.quote(f"'{sheet_name}'!A{target_row_num}")
        gapi_request(
            "PUT",
            f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/{upd_rng}?valueInputOption=USER_ENTERED",
            access_token,
            body={"values": [row_values]},
        )
    else:
        app_rng = urllib.parse.quote(f"'{sheet_name}'!A1")
        gapi_request(
            "POST",
            f"https://sheets.googleapis.com/v4/spreadsheets/{spreadsheet_id}/values/{app_rng}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS",
            access_token,
            body={"values": [row_values]},
        )


def enqueue_pending_upload(task_item: dict) -> None:
    items = []
    if PENDING_UPLOADS_PATH.is_file():
        try:
            items = json.loads(PENDING_UPLOADS_PATH.read_text(encoding="utf-8"))
        except Exception:
            items = []
    items = [x for x in items if not (x.get("type") == task_item.get("type") and x.get("job_id") == task_item.get("job_id"))]
    items.append(task_item)
    PENDING_UPLOADS_PATH.write_text(json.dumps(items, indent=2, ensure_ascii=False), encoding="utf-8")


def provision_hierarchy(drive_token: str, sheets_token: str, cfg: dict) -> dict:
    folders = cfg.setdefault("folders", {})
    root_cfg = folders.setdefault("root", {"name": "CIMOSPHERE AI CONTENT STUDIO", "id": ""})
    root_info = find_or_create_folder(drive_token, root_cfg["name"], None, root_cfg.get("id"))
    root_cfg["id"] = root_info["id"]
    cfg["root_folder_id"] = root_info["id"]

    for group_key, group_def in [
        ("interactive_video", ("01_INTERACTIVE_VIDEO", ["FINAL_EXPORTS", "PREVIEWS", "PROJECT_ASSETS", "METADATA", "ARCHIVE"])),
        ("clip_motion", ("02_CLIP_MOTION", ["SOURCE_REFERENCES", "FINAL_CLIPS", "PREVIEWS", "TRANSCRIPTS", "HIGHLIGHT_ANALYSIS", "METADATA", "ARCHIVE"])),
        ("project_reports", ("03_PROJECT_REPORTS", ["WORKFLOW_LOGS", "EXECUTION_REPORTS"])),
    ]:
        g_name, sub_list = group_def
        g_obj = folders.setdefault(group_key, {"name": g_name, "id": "", "subfolders": {}})
        g_info = find_or_create_folder(drive_token, g_name, root_info["id"], g_obj.get("id"))
        g_obj["id"] = g_info["id"]
        subs = g_obj.setdefault("subfolders", {})
        for s_name in sub_list:
            s_key = s_name.lower()
            s_obj = subs.setdefault(s_key, {"name": s_name, "id": ""})
            s_info = find_or_create_folder(drive_token, s_name, g_info["id"], s_obj.get("id"))
            s_obj["id"] = s_info["id"]

    sps = cfg.setdefault("spreadsheets", {})
    sp_a = sps.setdefault("interactive_video_tracker", {
        "name": "CIMOSPHERE — INTERACTIVE VIDEO PRODUCTION TRACKER",
        "spreadsheet_id": "",
    })
    sp_a["spreadsheet_id"] = find_or_create_spreadsheet(
        drive_token,
        sheets_token,
        sp_a["name"],
        folders["interactive_video"]["id"],
        SPREADSHEET_A_SHEETS,
        sp_a.get("spreadsheet_id"),
    )

    sp_b = sps.setdefault("clip_motion_tracker", {
        "name": "CIMOSPHERE — CLIP MOTION PRODUCTION TRACKER",
        "spreadsheet_id": "",
    })
    sp_b["spreadsheet_id"] = find_or_create_spreadsheet(
        drive_token,
        sheets_token,
        sp_b["name"],
        folders["clip_motion"]["id"],
        SPREADSHEET_B_SHEETS,
        sp_b.get("spreadsheet_id"),
    )

    cfg["provisioned_on_drive"] = True
    cfg["oauth_status"] = "ACTIVE"
    cfg["last_sync_attempt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    save_drive_config(cfg)
    return cfg


def main() -> int:
    action = sys.argv[1] if len(sys.argv) > 1 else "provision"
    stdin_raw = sys.stdin.read().strip()
    payload = json.loads(stdin_raw) if stdin_raw else {}
    auth_cfg = payload.get("auth", payload)
    cfg = load_drive_config()

    # Always update local tracker first if sheet rows are passed
    if action == "upsert-local-only":
        target = payload.get("target", "clip_motion")
        sheet_name = payload.get("sheet_name", "Clip Jobs")
        match_col = payload.get("match_col", "Job ID")
        row_data = payload.get("row", {})
        if target == "interactive_video":
            saved = upsert_local_tracker(TRACKER_A_LOCAL, SPREADSHEET_A_SHEETS, sheet_name, match_col, row_data)
        else:
            saved = upsert_local_tracker(TRACKER_B_LOCAL, SPREADSHEET_B_SHEETS, sheet_name, match_col, row_data)
        print(json.dumps({"success": True, "saved": saved}))
        return 0

    try:
        drive_token = refresh_access_token(auth_cfg.get("driveAuth") or auth_cfg)
        sheets_token = refresh_access_token(auth_cfg.get("sheetsAuth") or auth_cfg)
        access_token = drive_token
    except Exception as oauth_err:
        err_msg = str(oauth_err)
        cfg["oauth_status"] = "OAUTH_RECONNECT_REQUIRED"
        cfg["last_sync_attempt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        save_drive_config(cfg)

        if action in ("upload-interactive", "upload-clip-job"):
            job_id = payload.get("job_id") or payload.get("content_id") or "UNKNOWN"
            enqueue_pending_upload({"type": action, "job_id": job_id, "payload": {k: v for k, v in payload.items() if k != "auth"}})
            if action == "upload-interactive":
                row_data = payload.get("tracker_row") or {
                    "Job ID": job_id,
                    "Project Name": "Cimosphere AI Video Factory",
                    "Content Topic": payload.get("topic", ""),
                    "Script Status": "COMPLETED",
                    "Asset Generation Status": "COMPLETED",
                    "Voice Generation Status": "COMPLETED",
                    "Rendering Status": "COMPLETED",
                    "Upload Status": "PENDING_OAUTH_RECONNECT",
                    "Final Video URL": payload.get("local_video_path", ""),
                    "Local Export Path": payload.get("local_video_path", ""),
                    "Duration": str(payload.get("duration_sec", "")),
                    "Created At": payload.get("created_at", ""),
                    "Completed At": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "Error Message": "OAuth token expired (invalid_grant). Staged in pending_drive_uploads.json for automatic Drive sync after n8n OAuth reconnect.",
                }
                upsert_local_tracker(TRACKER_A_LOCAL, SPREADSHEET_A_SHEETS, "Video Production", "Job ID", row_data)
            else:
                row_data = payload.get("tracker_row") or {
                    "Job ID": job_id,
                    "Source URL": payload.get("source_url", ""),
                    "Platform": payload.get("platform", ""),
                    "Original Title": payload.get("original_title", ""),
                    "Source Duration": str(payload.get("source_duration", "")),
                    "Job Status": "RENDERED_LOCAL_PENDING_DRIVE_OAUTH",
                    "Total Candidates": str(payload.get("total_candidates", 0)),
                    "Selected Clips": str(payload.get("selected_clips_count", 0)),
                    "Rendering Status": "COMPLETED",
                    "Upload Status": "PENDING_OAUTH_RECONNECT",
                    "Google Drive Folder URL": payload.get("local_export_dir", ""),
                    "Created At": payload.get("created_at", ""),
                    "Completed At": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "Error Message": "OAuth token expired (invalid_grant). Staged in pending_drive_uploads.json for automatic Drive sync after n8n OAuth reconnect.",
                }
                upsert_local_tracker(TRACKER_B_LOCAL, SPREADSHEET_B_SHEETS, "Clip Jobs", "Job ID", row_data)
                for h_row in payload.get("highlight_rows", []):
                    upsert_local_tracker(TRACKER_B_LOCAL, SPREADSHEET_B_SHEETS, "Highlight Analysis", "Candidate ID", h_row)
                for f_row in payload.get("feedback_rows", []):
                    upsert_local_tracker(TRACKER_B_LOCAL, SPREADSHEET_B_SHEETS, "Clip Performance & Feedback", "Clip ID", f_row)

        print(json.dumps({
            "success": False,
            "drive_uploaded": False,
            "oauth_expired": True,
            "oauth_status": "OAUTH_RECONNECT_REQUIRED",
            "queued_for_recovery": action in ("upload-interactive", "upload-clip-job"),
            "error_stage": "DRIVE_UPLOAD",
            "error": f"Google OAuth token expired/revoked ({err_msg}). Reconnect Google OAuth in n8n UI (http://localhost:5678/home/credentials) and run POST /drive/sync-pending.",
        }))
        return 0

    # OAuth is valid! Ensure Drive hierarchy & both Tracker Spreadsheets exist
    cfg = provision_hierarchy(drive_token, sheets_token, cfg)

    if action == "provision":
        print(json.dumps({
            "success": True,
            "provisioned": True,
            "config": cfg,
        }))
        return 0

    if action == "upload-interactive":
        content_id = payload.get("content_id") or payload.get("job_id")
        export_mp4 = Path(payload.get("local_video_path") or (ROOT_DIR / "video-motion" / "export" / f"{content_id}_final.mp4"))
        pkg_dir = ROOT_DIR / "video-motion" / "export" / content_id
        meta_path = pkg_dir / "metadata.json"
        thumb_path = pkg_dir / "thumbnail.jpg"

        iv_subs = cfg["folders"]["interactive_video"]["subfolders"]
        vid_up = upload_verified_file(access_token, iv_subs["final_exports"]["id"], export_mp4, f"{content_id}_final.mp4", "video/mp4")
        meta_up = {}
        if meta_path.is_file():
            meta_up = upload_verified_file(access_token, iv_subs["metadata"]["id"], meta_path, f"{content_id}_metadata.json", "application/json")
        if thumb_path.is_file():
            upload_verified_file(access_token, iv_subs["previews"]["id"], thumb_path, f"{content_id}_thumbnail.jpg", "image/jpeg")

        drive_url = vid_up.get("webViewLink") or f"https://drive.google.com/file/d/{vid_up['id']}/view"
        row_data = {
            "Job ID": content_id,
            "Project Name": "Cimosphere Interactive Video",
            "Content Topic": payload.get("topic", ""),
            "Script Status": "COMPLETED",
            "Asset Generation Status": "COMPLETED",
            "Voice Generation Status": "COMPLETED",
            "Rendering Status": "COMPLETED",
            "Upload Status": "UPLOADED",
            "Final Video URL": drive_url,
            "Local Export Path": str(export_mp4).replace("\\", "/"),
            "Duration": str(payload.get("duration_sec", "")),
            "Created At": payload.get("created_at", ""),
            "Completed At": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "Error Message": "",
        }
        upsert_local_tracker(TRACKER_A_LOCAL, SPREADSHEET_A_SHEETS, "Video Production", "Job ID", row_data)
        sp_a_id = cfg["spreadsheets"]["interactive_video_tracker"]["spreadsheet_id"]
        upsert_google_sheet_row(sheets_token, sp_a_id, "Video Production", SPREADSHEET_A_SHEETS["Video Production"], "Job ID", row_data)

        print(json.dumps({
            "success": True,
            "drive_uploaded": True,
            "oauth_expired": False,
            "content_id": content_id,
            "drive_folder_id": iv_subs["final_exports"]["id"],
            "drive_file_id": vid_up["id"],
            "drive_video_url": drive_url,
            "metadata_file_id": meta_up.get("id", ""),
            "spreadsheet_id": sp_a_id,
            "spreadsheet_url": f"https://docs.google.com/spreadsheets/d/{sp_a_id}/edit",
        }))
        return 0

    if action == "upload-clip-job":
        job_id = payload.get("job_id")
        export_dir = Path(payload.get("local_export_dir") or (ROOT_DIR / "clip-motion" / "export" / "final" / job_id))
        cm_subs = cfg["folders"]["clip_motion"]["subfolders"]
        job_folder = find_or_create_folder(access_token, job_id, cm_subs["final_clips"]["id"])
        job_folder_id = job_folder["id"]
        job_folder_url = job_folder.get("webViewLink") or f"https://drive.google.com/drive/folders/{job_folder_id}"

        uploaded_clips = []
        uploaded_metadata_files = []
        if export_dir.is_dir():
            for f in sorted(export_dir.iterdir()):
                if f.is_file() and f.suffix.lower() == ".mp4":
                    up = upload_verified_file(access_token, job_folder_id, f, f.name, "video/mp4")
                    uploaded_clips.append({
                        "file_name": f.name,
                        "clip_id": f.stem,
                        "file_id": up["id"],
                        "drive_url": up.get("webViewLink") or f"https://drive.google.com/file/d/{up['id']}/view",
                        "size_bytes": int(up.get("size") or f.stat().st_size),
                        "verified": bool(up.get("verified")),
                    })

                    # Mandatory per-clip metadata `.txt` in the EXACT SAME Google Drive folder (AGENTS.md 3.8)
                    txt_file = export_dir / f"{f.stem}.txt"
                    if not txt_file.is_file():
                        raise RuntimeError(f"METADATA_MISSING: Expected per-clip metadata file {txt_file.name} alongside {f.name}")
                    up_txt = upload_verified_file(access_token, job_folder_id, txt_file, txt_file.name, "text/plain; charset=utf-8")
                    uploaded_metadata_files.append({
                        "file_name": txt_file.name,
                        "clip_id": f.stem,
                        "file_id": up_txt["id"],
                        "drive_url": up_txt.get("webViewLink") or f"https://drive.google.com/file/d/{up_txt['id']}/view",
                        "size_bytes": int(up_txt.get("size") or txt_file.stat().st_size),
                        "verified": bool(up_txt.get("verified")),
                    })

        metadata_verified = (
            len(uploaded_clips) > 0
            and len(uploaded_metadata_files) == len(uploaded_clips)
            and all(m.get("verified") for m in uploaded_metadata_files)
        )
        if not metadata_verified:
            raise RuntimeError(
                f"METADATA_UPLOAD_VERIFICATION_FAILED: Uploaded {len(uploaded_metadata_files)}/{len(uploaded_clips)} verified .txt metadata files."
            )

        txt_by_clip = {m["clip_id"]: m for m in uploaded_metadata_files}
        meta_file = export_dir / "metadata.json"
        if meta_file.is_file():
            meta_json = json.loads(meta_file.read_text(encoding="utf-8"))
            meta_json["google_drive_folder_id"] = job_folder_id
            meta_json["google_drive_folder_url"] = job_folder_url
            meta_json["metadata_txt_verified"] = metadata_verified
            for idx, clip_item in enumerate(meta_json.get("clips", [])):
                if idx < len(uploaded_clips):
                    clip_item["google_drive_file_id"] = uploaded_clips[idx]["file_id"]
                    clip_item["google_drive_url"] = uploaded_clips[idx]["drive_url"]
                    cid = clip_item.get("clip_id") or uploaded_clips[idx]["clip_id"]
                    if cid in txt_by_clip:
                        clip_item["google_drive_metadata_txt_file_id"] = txt_by_clip[cid]["file_id"]
                        clip_item["google_drive_metadata_txt_url"] = txt_by_clip[cid]["drive_url"]
            meta_file.write_text(json.dumps(meta_json, indent=2, ensure_ascii=False), encoding="utf-8")
            upload_verified_file(access_token, job_folder_id, meta_file, "metadata.json", "application/json")
            upload_verified_file(access_token, cm_subs["metadata"]["id"], meta_file, f"{job_id}_metadata.json", "application/json")

        transcript_file = ROOT_DIR / "clip-motion" / "workspace" / "transcripts" / job_id / "transcript.json"
        if transcript_file.is_file():
            upload_verified_file(access_token, cm_subs["transcripts"]["id"], transcript_file, f"{job_id}_transcript.json", "application/json")

        analysis_file = ROOT_DIR / "clip-motion" / "workspace" / "candidates" / job_id / "highlights.json"
        if analysis_file.is_file():
            upload_verified_file(access_token, cm_subs["highlight_analysis"]["id"], analysis_file, f"{job_id}_highlights.json", "application/json")

        row_data = {
            "Job ID": job_id,
            "Source URL": payload.get("source_url", ""),
            "Platform": payload.get("platform", ""),
            "Original Title": payload.get("original_title", ""),
            "Source Duration": str(payload.get("source_duration", "")),
            "Job Status": "SUCCESS",
            "Total Candidates": str(payload.get("total_candidates", 0)),
            "Selected Clips": str(len(uploaded_clips)),
            "Rendering Status": "COMPLETED",
            "Upload Status": "UPLOADED",
            "Google Drive Folder URL": job_folder_url,
            "Created At": payload.get("created_at", ""),
            "Completed At": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "Error Message": "",
        }
        sp_b_id = cfg["spreadsheets"]["clip_motion_tracker"]["spreadsheet_id"]
        upsert_local_tracker(TRACKER_B_LOCAL, SPREADSHEET_B_SHEETS, "Clip Jobs", "Job ID", row_data)
        upsert_google_sheet_row(sheets_token, sp_b_id, "Clip Jobs", SPREADSHEET_B_SHEETS["Clip Jobs"], "Job ID", row_data)

        for h_row in payload.get("highlight_rows", []):
            upsert_local_tracker(TRACKER_B_LOCAL, SPREADSHEET_B_SHEETS, "Highlight Analysis", "Candidate ID", h_row)
            upsert_google_sheet_row(sheets_token, sp_b_id, "Highlight Analysis", SPREADSHEET_B_SHEETS["Highlight Analysis"], "Candidate ID", h_row)

        for idx, f_row in enumerate(payload.get("feedback_rows", [])):
            if idx < len(uploaded_clips):
                f_row["Clip URL"] = uploaded_clips[idx]["drive_url"]
            upsert_local_tracker(TRACKER_B_LOCAL, SPREADSHEET_B_SHEETS, "Clip Performance & Feedback", "Clip ID", f_row)
            upsert_google_sheet_row(sheets_token, sp_b_id, "Clip Performance & Feedback", SPREADSHEET_B_SHEETS["Clip Performance & Feedback"], "Clip ID", f_row)

        print(json.dumps({
            "success": True,
            "drive_uploaded": True,
            "metadata_verified": metadata_verified,
            "oauth_expired": False,
            "job_id": job_id,
            "drive_folder_id": job_folder_id,
            "drive_folder_url": job_folder_url,
            "uploaded_clips": uploaded_clips,
            "uploaded_metadata_files": uploaded_metadata_files,
            "spreadsheet_id": sp_b_id,
            "spreadsheet_url": f"https://docs.google.com/spreadsheets/d/{sp_b_id}/edit",
        }))
        return 0

    return 0


if __name__ == "__main__":
    sys.exit(main())
