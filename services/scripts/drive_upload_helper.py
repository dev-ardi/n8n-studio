#!/usr/bin/env python3
"""
Cimosphere Video Factory — Google Drive Review Package Uploader (v2.0).
Features:
  1. Prefers the compressed export package from ./video-editor/export/{content_id}/
     (falling back to data/media/{content_id}/final/).
  2. Auto-increments the Google Drive REVIEW subfolder name (e.g. CIM-001 -> CIM-002 -> CIM-003)
     if a folder with the requested content_id already exists and contains a previous video,
     preventing accidental overwrite of earlier videos.
  3. Gracefully handles expired 7-day Google Cloud Testing OAuth tokens without crashing the
     render pipeline, staging the compressed package in ./video-editor/export/ for instant sync.
Never logs or prints secrets.
"""
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


def refresh_google_token(client_id: str, client_secret: str, refresh_token: str) -> str:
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


def list_existing_subfolders(access_token: str, parent_id: str) -> dict:
    q = urllib.parse.quote(
        f"'{parent_id}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
    )
    req = urllib.request.Request(
        f"https://www.googleapis.com/drive/v3/files?q={q}&fields=files(id,name,webViewLink)&pageSize=100",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        files = json.loads(resp.read().decode("utf-8")).get("files", [])
        return {f["name"]: f for f in files}


def folder_has_video(access_token: str, folder_id: str) -> bool:
    q = urllib.parse.quote(
        f"'{folder_id}' in parents and name = 'final_video.mp4' and trashed = false"
    )
    req = urllib.request.Request(
        f"https://www.googleapis.com/drive/v3/files?q={q}&fields=files(id,name)",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        files = json.loads(resp.read().decode("utf-8")).get("files", [])
        return len(files) > 0


def resolve_or_create_unique_subfolder(
    access_token: str,
    parent_id: str,
    requested_name: str,
    allow_auto_increment: bool = True,
) -> tuple[dict, str]:
    existing_map = list_existing_subfolders(access_token, parent_id)
    target_name = requested_name

    if target_name in existing_map:
        existing_folder = existing_map[target_name]
        if allow_auto_increment and folder_has_video(access_token, existing_folder["id"]):
            # Auto-increment CIM-NNN -> next free CIM-NNN in Google Drive
            m = re.match(r"^([A-Za-z]+-)(\d+)$", target_name)
            prefix = m.group(1) if m else "CIM-"
            num = int(m.group(2)) if m else 1
            while f"{prefix}{num:03d}" in existing_map:
                num += 1
            target_name = f"{prefix}{num:03d}"
        else:
            return existing_folder, target_name

    create_req = urllib.request.Request(
        "https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink",
        data=json.dumps({
            "name": target_name,
            "mimeType": "application/vnd.google-apps.folder",
            "parents": [parent_id],
        }).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(create_req, timeout=20) as resp:
        created = json.loads(resp.read().decode("utf-8"))
        return created, target_name


def upload_or_replace_file(
    access_token: str,
    folder_id: str,
    file_path: Path,
    target_name: str,
    mime_type: str,
) -> dict:
    q = urllib.parse.quote(
        f"'{folder_id}' in parents and name = '{target_name}' and trashed = false"
    )
    list_req = urllib.request.Request(
        f"https://www.googleapis.com/drive/v3/files?q={q}&fields=files(id,name)",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    with urllib.request.urlopen(list_req, timeout=20) as resp:
        existing = json.loads(resp.read().decode("utf-8")).get("files", [])

    for old in existing:
        try:
            del_req = urllib.request.Request(
                f"https://www.googleapis.com/drive/v3/files/{old['id']}",
                headers={"Authorization": f"Bearer {access_token}"},
                method="DELETE",
            )
            urllib.request.urlopen(del_req, timeout=15).read()
        except Exception:
            pass

    boundary = "===CIMOSPHERE_MULTIPART_BOUNDARY_9921==="
    meta_bytes = json.dumps({"name": target_name, "parents": [folder_id]}).encode("utf-8")
    file_bytes = file_path.read_bytes()

    body = (
        f"--{boundary}\r\n"
        f"Content-Type: application/json; charset=UTF-8\r\n\r\n".encode("utf-8")
        + meta_bytes
        + f"\r\n--{boundary}\r\nContent-Type: {mime_type}\r\n\r\n".encode("utf-8")
        + file_bytes
        + f"\r\n--{boundary}--\r\n".encode("utf-8")
    )

    up_req = urllib.request.Request(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,webContentLink,size",
        data=body,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": f"multipart/related; boundary={boundary}",
        },
        method="POST",
    )
    with urllib.request.urlopen(up_req, timeout=120) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> int:
    if len(sys.argv) < 3:
        print(json.dumps({"success": False, "error": "Usage: drive_upload_helper.py <content_id> <review_folder_id>"}))
        return 1

    content_id = sys.argv[1].strip()
    review_folder_id = sys.argv[2].strip().split("?")[0]

    stdin_raw = sys.stdin.read().strip()
    auth_cfg = json.loads(stdin_raw) if stdin_raw else {}

    root_dir = Path(__file__).resolve().parents[2]
    export_dir = root_dir / "video-motion" / "export" / content_id
    media_base = Path(auth_cfg.get("mediaBase", str(root_dir / "data" / "media"))) / content_id / "final"
    source_dir = export_dir if (export_dir / "final_video.mp4").is_file() else media_base
    flat_export_mp4 = root_dir / "video-motion" / "export" / f"{content_id}_final.mp4"

    try:
        access_token = refresh_google_token(
            auth_cfg["clientId"],
            auth_cfg["clientSecret"],
            auth_cfg["refreshToken"],
        )
    except Exception as oauth_err:
        # Resilient fallback: do not crash the pipeline if the 7-day Google Testing OAuth token expired
        local_url = str(flat_export_mp4 if flat_export_mp4.is_file() else (source_dir / "final_video.mp4")).replace("\\", "/")
        print(json.dumps({
            "success": True,
            "drive_uploaded": False,
            "oauth_expired": True,
            "content_id": content_id,
            "resolved_drive_folder_name": content_id,
            "drive_folder_id": review_folder_id,
            "drive_folder_url": f"https://drive.google.com/drive/folders/{review_folder_id}",
            "drive_file_id": f"LOCAL_EXPORT_{content_id}",
            "drive_video_url": f"file:///{local_url}",
            "export_video_path": local_url,
            "oauth_notice": f"Video sudah terkompresi di {local_url}. Token OAuth Google perlu klik Reconnect di n8n UI (http://localhost:5678/home/credentials) agar terunggah otomatis ke Google Drive.",
        }))
        return 0

    allow_auto_inc = auth_cfg.get("allowAutoIncrement", True)
    sub_folder, resolved_folder_name = resolve_or_create_unique_subfolder(
        access_token,
        review_folder_id,
        content_id,
        allow_auto_increment=allow_auto_inc,
    )
    subfolder_id = sub_folder["id"]
    subfolder_url = sub_folder.get("webViewLink") or f"https://drive.google.com/drive/folders/{subfolder_id}"

    files_to_upload = [
        ("final_video.mp4", "video/mp4"),
        ("script.txt", "text/plain"),
        ("thumbnail.jpg", "image/jpeg"),
        ("metadata.json", "application/json"),
    ]

    uploaded_files = {}
    for fname, mtype in files_to_upload:
        fpath = source_dir / fname
        if not fpath.is_file():
            fpath = media_base / fname
        if fpath.is_file():
            res = upload_or_replace_file(access_token, subfolder_id, fpath, fname, mtype)
            uploaded_files[fname] = res

    video_info = uploaded_files.get("final_video.mp4", {})
    print(json.dumps({
        "success": True,
        "drive_uploaded": True,
        "oauth_expired": False,
        "content_id": content_id,
        "resolved_drive_folder_name": resolved_folder_name,
        "drive_folder_id": subfolder_id,
        "drive_folder_url": subfolder_url,
        "drive_file_id": video_info.get("id", ""),
        "drive_video_url": video_info.get("webViewLink", subfolder_url),
        "export_video_path": str(flat_export_mp4).replace("\\", "/"),
        "uploaded_files": uploaded_files,
    }))
    return 0


if __name__ == "__main__":
    sys.exit(main())
