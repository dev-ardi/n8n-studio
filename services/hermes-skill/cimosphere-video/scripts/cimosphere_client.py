#!/usr/bin/env python3
"""
Cimosphere Video Factory v2.0 — Hermes Agent to n8n & Worker Client.
Supports:
  1. `menu`        — Sends interactive Telegram Inline Keyboard Bubble choices:
                     [1] Generate Langsung dari Telegram (Paragraf Bebas)
                     [2] Eksekusi dari Google Spreadsheet (Pilih Row / Content ID)
                     [3] Cek Progress Video (%)
  2. `request`     — Generates a video from structured args OR a free-form Indonesian
                     paragraph (`--paragraph "..."`), auto-incrementing content_id
                     (CIM-002, CIM-003, ...) and filling all 49 CONTENT_QUEUE columns.
  3. `execute-row` — Executes video production from an existing Spreadsheet row
                     (`--row 2` or `--content-id EDU-0001`).
  4. `status`      — Tracks real-time production progress percentage (0%..100%),
                     current stage, ./video-editor/export/ path, and Google Drive link.
  5. `list-rows`   — Lists available rows and Content IDs in CONTENT_QUEUE.
Never logs or prints secrets.
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


def load_env_files() -> dict:
    env_data = {}
    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "hermes" / ".env",
        Path.home() / ".hermes" / ".env",
        Path(__file__).resolve().parents[4] / ".env",
        Path.cwd() / ".env",
    ]
    for path in candidates:
        if path.is_file():
            for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
                t = line.strip()
                if t and not t.startswith("#") and "=" in t:
                    k, v = t.split("=", 1)
                    k = k.strip()
                    v = v.strip().strip('"').strip("'")
                    if k not in env_data or not env_data[k]:
                        env_data[k] = v
    for k, v in os.environ.items():
        if v:
            env_data[k] = v
    return env_data


def get_allowed_users(env: dict) -> set:
    raw = env.get("TELEGRAM_ALLOWED_USER_IDS") or env.get("TELEGRAM_ALLOWED_USERS") or ""
    return {x.strip() for x in raw.split(",") if x.strip()}


def http_json(method: str, url: str, headers: dict = None, body: dict = None, timeout: int = 30) -> dict:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req_headers = {"Accept": "application/json", **(headers or {})}
    if data is not None:
        req_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        return json.loads(raw) if raw.strip() else {}


def parse_freeform_paragraph(paragraph: str) -> dict:
    """
    Extracts topic, duration_sec (clamped 60-120s), audience, tone, angle, cta,
    and optional section breakdown from a free-form Indonesian paragraph in Telegram.
    """
    text = (paragraph or "").strip()
    dur_match = re.search(r"(\d{2,3})\s*(?:detik|sec|s\b)", text, re.IGNORECASE)
    raw_dur = int(dur_match.group(1)) if dur_match else 90
    duration_sec = max(60, min(120, raw_dur))

    audience = "Pemula"
    if re.search(r"\b(lanjut|advanced|engineer|developer|programmer)\b", text, re.IGNORECASE):
        audience = "Developer & Engineer"
    elif re.search(r"\b(founder|pebisnis|startup|umkm)\b", text, re.IGNORECASE):
        audience = "Founder & Profesional"

    tone = "Edukasi santai"
    if re.search(r"\b(serius|ilmiah|akademis|mendalam)\b", text, re.IGNORECASE):
        tone = "Ilmiah & mendalam"

    # Extract core topic from first sentence or "tentang ..."
    topic_match = re.search(
        r"(?:tentang|topik|video|jelaskan|mengenai)\s+([^.,;\n]{5,90})",
        text,
        re.IGNORECASE,
    )
    if topic_match:
        topic = topic_match.group(1).strip()
        topic = re.sub(r"\s+dengan\s+durasi.*$", "", topic, flags=re.IGNORECASE).strip()
    else:
        first_sent = re.split(r"[.!?\n]", text)[0].strip()
        topic = first_sent[:85] if len(first_sent) >= 4 else "Eksplorasi Sains & AI Cimosphere"

    # Check if paragraph contains explicit sections ("section 1 ... section 2 ...")
    sec_matches = re.findall(
        r"(?:section|bagian|scene)\s*(\d+)[^\"'\n]*[\"']([^\"']+)[\"']",
        text,
        re.IGNORECASE,
    )
    custom_sections = []
    if len(sec_matches) >= 2:
        per_dur = max(10, round(duration_sec / max(3, len(sec_matches))))
        scene_types = [
            "hero_scene",
            "character_scene",
            "illustration_scene",
            "process_scene",
            "diagram_scene",
            "conclusion_scene",
        ]
        for idx, (snum, stext) in enumerate(sec_matches):
            custom_sections.append({
                "scene_id": f"scene_00{idx + 1}",
                "section": f"0{idx + 1} · BAGIAN {snum}",
                "scene_type": scene_types[idx % len(scene_types)],
                "duration_sec": per_dur,
                "on_screen_text": stext.upper()[:48],
                "narration": stext.strip(),
                "speech_bubble": stext.strip()[:80],
                "visual_description": f"Visualisasi {stext.strip()}",
            })

    return {
        "topic": topic,
        "duration_sec": duration_sec,
        "requested_duration_raw": raw_dur,
        "audience": audience,
        "angle": f"Penjelasan visual dinamis untuk {audience.lower()}",
        "tone": tone,
        "cta": "Ikuti Cimosphere untuk belajar AI & Sains setiap hari",
        "source_notes": f"Telegram Paragraph Input: {text[:350]}",
        "custom_sections": custom_sections if len(custom_sections) >= 3 else None,
    }


def cmd_menu(args: argparse.Namespace) -> int:
    """
    Sends interactive Telegram Inline Keyboard Bubble choices & outputs structured menu JSON.
    """
    env = load_env_files()
    worker_url = env.get("WORKER_HOST_URL") or "http://127.0.0.1:3001"
    allowed_users = get_allowed_users(env)
    default_user = next(iter(allowed_users), "")
    chat_id = str(args.chat_id or os.environ.get("HERMES_TELEGRAM_CHAT_ID") or env.get("TELEGRAM_HOME_CHANNEL") or default_user).strip()

    rows_resp = {}
    try:
        rows_resp = http_json("GET", f"{worker_url}/sheets/rows", timeout=10)
    except Exception:
        rows_resp = {"rows": []}

    rows = rows_resp.get("rows", [])
    row_lines = []
    inline_buttons = [
        [
            {
                "text": "✍️ 1. Generate Langsung dari Telegram (Paragraf Bebas)",
                "callback_data": "cimo_mode_direct",
            }
        ]
    ]

    for r in rows[:6]:
        rnum = r.get("row_number")
        cid = r.get("content_id")
        top = (r.get("topic") or "")[:32]
        st = r.get("status") or "DRAFT"
        row_lines.append(f"  • Row {rnum} | {cid} ({st}) — {r.get('topic')} [{r.get('duration_sec', 90)}s]")
        inline_buttons.append([
            {
                "text": f"📊 Row {rnum} ({cid}): {top}",
                "callback_data": f"cimo_row_{rnum}_{cid}",
            }
        ])

    inline_buttons.append([
        {
            "text": "📈 Cek Progress Video Terakhir (%)",
            "callback_data": "cimo_check_status",
        }
    ])

    menu_text = "\n".join([
        "🚀 *CIMOSPHERE AI VIDEO FACTORY v2.0*",
        "",
        "Silakan pilih metode pembuatan video yang Anda inginkan:",
        "",
        "1️⃣ *Generate Langsung dari Telegram (Paragraf Bebas)*",
        "   Ketik langsung topik atau cerita lengkap dalam bentuk paragraf. Seluruh kolom konfigurasi & hasil script di Google Sheets (`CONTENT_QUEUE`) akan diisi otomatis.",
        "",
        "2️⃣ *Eksekusi dari Google Spreadsheet (`CONTENT_QUEUE`)*",
        "   Pilih berdasarkan *Nomor Row* atau *Content ID* yang tersedia di sheet:",
        *(row_lines if row_lines else ["  • Row 2 | EDU-0001 (DRAFT) — Kenapa langit berwarna biru?"]),
        "",
        "3️⃣ *Cek Progress Render Video (%)*",
        "   Pantau persentase proses render, kompresi `./video-editor/export/`, dan link Google Drive.",
    ])

    sent_live = False
    if args.send_telegram and chat_id:
        try:
            tg_res = http_json(
                "POST",
                f"{worker_url}/telegram/notify",
                body={
                    "send_telegram": True,
                    "chat_id": chat_id,
                    "custom_text": menu_text.replace("*", ""),
                    "reply_markup": {"inline_keyboard": inline_buttons},
                },
                timeout=15,
            )
            sent_live = bool(tg_res.get("sent_live"))
        except Exception:
            pass

    print(json.dumps({
        "success": True,
        "sent_telegram_bubbles": sent_live,
        "menu_text": menu_text,
        "available_sheet_rows": rows,
        "bubble_options": [
            "1. Generate Langsung dari Telegram (Paragraf Bebas)",
            *[f"2.{i+1}. Eksekusi Spreadsheet Row {r.get('row_number')} ({r.get('content_id')}: {r.get('topic')})" for i, r in enumerate(rows[:6])],
            "3. Cek Progress Video (%)",
        ],
    }, ensure_ascii=False, indent=2))
    return 0


def cmd_list_rows(args: argparse.Namespace) -> int:
    env = load_env_files()
    worker_url = env.get("WORKER_HOST_URL") or "http://127.0.0.1:3001"
    try:
        data = http_json("GET", f"{worker_url}/sheets/rows", timeout=10)
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    except Exception as exc:
        print(json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False, indent=2))
        return 1


def cmd_request(args: argparse.Namespace) -> int:
    env = load_env_files()
    webhook_url = env.get("HERMES_N8N_WEBHOOK_URL") or env.get("N8N_WEBHOOK_URL") or "http://localhost:5678/webhook/cimosphere/request"
    worker_url = env.get("WORKER_HOST_URL") or "http://127.0.0.1:3001"
    token = env.get("HERMES_N8N_WEBHOOK_TOKEN") or env.get("N8N_WEBHOOK_TOKEN") or ""
    if not token:
        print(json.dumps({"success": False, "error": "Missing HERMES_N8N_WEBHOOK_TOKEN in environment."}))
        return 1

    allowed_users = get_allowed_users(env)
    default_user = next(iter(allowed_users), "")
    user_id = str(args.user_id or os.environ.get("HERMES_TELEGRAM_USER_ID") or default_user).strip()
    chat_id = str(args.chat_id or os.environ.get("HERMES_TELEGRAM_CHAT_ID") or env.get("TELEGRAM_HOME_CHANNEL") or user_id).strip()

    if allowed_users and user_id not in allowed_users:
        print(json.dumps({
            "success": False,
            "error": f"Unauthorized Telegram user_id '{user_id}'. Only authorized users may submit production jobs."
        }))
        return 1

    # Support free-form paragraph input from Telegram OR structured arguments
    if args.paragraph:
        parsed_p = parse_freeform_paragraph(args.paragraph)
        topic = args.topic or parsed_p["topic"]
        duration_sec = int(args.duration) if args.duration else parsed_p["duration_sec"]
        audience = args.audience or parsed_p["audience"]
        angle = args.angle or parsed_p["angle"]
        tone = args.tone or parsed_p["tone"]
        cta = args.cta or parsed_p["cta"]
        source_notes = parsed_p["source_notes"]
        custom_sections = parsed_p["custom_sections"]
    else:
        topic = (args.topic or "").strip()
        duration_sec = int(args.duration or 90)
        audience = (args.audience or "Pemula").strip()
        angle = (args.angle or f"Penjelasan untuk {audience.lower()}").strip()
        tone = (args.tone or "Edukasi santai").strip()
        cta = (args.cta or "Ikuti Cimosphere untuk belajar AI").strip()
        source_notes = f"Telegram Direct Request: {topic}"
        custom_sections = None

    if not topic:
        print(json.dumps({"success": False, "error": "Topic atau paragraf wajib diisi."}))
        return 1

    if duration_sec < 60 or duration_sec > 120:
        print(json.dumps({"success": False, "error": "Durasi video harus antara 60 hingga 120 detik."}))
        return 1

    language = (args.language or "id").strip()

    # Obtain guaranteed unique auto-incremented content_id (CIM-002, CIM-003, ...) from worker
    content_id = (args.content_id or "").strip()
    try:
        next_res = http_json(
            "GET",
            f"{worker_url}/content/next-id?requested={urllib.parse.quote(content_id)}",
            timeout=8,
        )
        content_id = next_res.get("content_id") or content_id
    except Exception:
        pass

    payload = {
        "source": "hermes_telegram",
        "action": "create_video",
        "content_id": content_id,
        "chat_id": chat_id,
        "user_id": user_id,
        "send_telegram": not args.no_telegram,
        "force_new": True,
        "content": {
            "content_id": content_id,
            "topic": topic,
            "angle": angle,
            "language": language,
            "duration_sec": duration_sec,
            "audience": audience,
            "tone": tone,
            "cta": cta,
            "source_notes": source_notes,
            "custom_sections": custom_sections,
        },
    }

    try:
        data = http_json(
            "POST",
            webhook_url,
            headers={"X-Cimosphere-Token": token},
            body=payload,
            timeout=30,
        )
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0 if data.get("success", True) else 1
    except urllib.error.HTTPError as he:
        err_body = he.read().decode("utf-8", errors="replace")
        print(json.dumps({
            "success": False,
            "http_status": he.code,
            "error": err_body,
        }, ensure_ascii=False, indent=2))
        return 1
    except Exception as exc:
        print(json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False, indent=2))
        return 1


def cmd_execute_row(args: argparse.Namespace) -> int:
    """
    Executes video production for a specific Spreadsheet row_number (e.g. --row 2)
    or existing content_id (e.g. --content-id EDU-0001).
    """
    env = load_env_files()
    worker_url = env.get("WORKER_HOST_URL") or "http://127.0.0.1:3001"
    webhook_url = env.get("HERMES_N8N_WEBHOOK_URL") or env.get("N8N_WEBHOOK_URL") or "http://localhost:5678/webhook/cimosphere/request"
    token = env.get("HERMES_N8N_WEBHOOK_TOKEN") or env.get("N8N_WEBHOOK_TOKEN") or ""

    allowed_users = get_allowed_users(env)
    default_user = next(iter(allowed_users), "")
    user_id = str(args.user_id or os.environ.get("HERMES_TELEGRAM_USER_ID") or default_user).strip()
    chat_id = str(args.chat_id or os.environ.get("HERMES_TELEGRAM_CHAT_ID") or env.get("TELEGRAM_HOME_CHANNEL") or user_id).strip()

    q_params = {}
    if args.row:
        q_params["row_number"] = str(args.row)
    if args.content_id:
        q_params["content_id"] = str(args.content_id).strip()

    if not q_params:
        print(json.dumps({"success": False, "error": "Harap berikan --row <nomor_baris> atau --content-id <ID>."}))
        return 1

    try:
        row_info = http_json("GET", f"{worker_url}/sheets/status?{urllib.parse.urlencode(q_params)}", timeout=10)
    except urllib.error.HTTPError as he:
        print(json.dumps({"success": False, "error": f"Row/ID tidak ditemukan di CONTENT_QUEUE (HTTP {he.code})."}))
        return 1

    content_id = row_info.get("content_id")
    topic = row_info.get("topic") or "Topik Spreadsheet Cimosphere"
    raw_dur = int(row_info.get("duration_sec") or 90)
    duration_sec = max(60, min(120, raw_dur))

    payload = {
        "source": "hermes_telegram_sheet_row",
        "action": "execute_sheet_row",
        "row_number": row_info.get("row_number"),
        "content_id": content_id,
        "chat_id": chat_id,
        "user_id": user_id,
        "send_telegram": not args.no_telegram,
        "force_new": True,
        "content": {
            "content_id": content_id,
            "row_number": row_info.get("row_number"),
            "topic": topic,
            "angle": f"Eksekusi dari Spreadsheet Row {row_info.get('row_number')} ({content_id})",
            "language": "id",
            "duration_sec": duration_sec,
            "audience": "Pemula",
            "tone": "Edukasi santai",
            "cta": "Ikuti Cimosphere untuk belajar AI & Sains setiap hari",
            "source_notes": f"Executed from CONTENT_QUEUE Row {row_info.get('row_number')} ({content_id})",
        },
    }

    try:
        data = http_json(
            "POST",
            webhook_url,
            headers={"X-Cimosphere-Token": token},
            body=payload,
            timeout=30,
        )
        data["executed_from_row"] = row_info.get("row_number")
        data["topic"] = topic
        data["duration_sec"] = duration_sec
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    except Exception as exc:
        print(json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False, indent=2))
        return 1


def cmd_status(args: argparse.Namespace) -> int:
    env = load_env_files()
    status_url = env.get("HERMES_N8N_STATUS_URL") or env.get("N8N_STATUS_WEBHOOK_URL") or "http://localhost:5678/webhook/cimosphere/status"
    worker_url = env.get("WORKER_HOST_URL") or "http://127.0.0.1:3001"
    token = env.get("HERMES_N8N_WEBHOOK_TOKEN") or env.get("N8N_WEBHOOK_TOKEN") or ""

    content_id = (args.content_id or "").strip()
    if not content_id or content_id.lower() == "latest":
        try:
            rows_data = http_json("GET", f"{worker_url}/sheets/rows", timeout=8)
            rows = rows_data.get("rows", [])
            if rows:
                content_id = rows[-1].get("content_id", "CIM-001")
        except Exception:
            content_id = "CIM-001"

    query = urllib.parse.urlencode({"content_id": content_id})
    try:
        data = http_json(
            "GET",
            f"{status_url}?{query}",
            headers={"X-Cimosphere-Token": token},
            timeout=15,
        )
        print(json.dumps(data, ensure_ascii=False, indent=2))
        return 0
    except Exception:
        # Fallback direct to local worker status endpoint
        try:
            data = http_json("GET", f"{worker_url}/sheets/status?{query}", timeout=10)
            print(json.dumps(data, ensure_ascii=False, indent=2))
            return 0
        except Exception as exc:
            print(json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False, indent=2))
            return 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Cimosphere Video Factory v2.0 Hermes Client")
    sub = parser.add_subparsers(dest="command", required=True)

    p_menu = sub.add_parser("menu", help="Show interactive Telegram Bubble menu (Direct vs Spreadsheet Row)")
    p_menu.add_argument("--chat-id", default="", help="Telegram chat ID")
    p_menu.add_argument("--send-telegram", action="store_true", help="Send inline keyboard bubbles directly to Telegram chat")
    p_menu.set_defaults(func=cmd_menu)

    p_rows = sub.add_parser("list-rows", help="List available rows in CONTENT_QUEUE spreadsheet")
    p_rows.set_defaults(func=cmd_list_rows)

    p_req = sub.add_parser("request", help="Submit a new Cimosphere video production request (from topic or free-form paragraph)")
    p_req.add_argument("--topic", default="", help="Video topic in Indonesian")
    p_req.add_argument("--paragraph", default="", help="Free-form Indonesian paragraph describing the desired video")
    p_req.add_argument("--content-id", default="", help="Optional specific Content ID (auto-increments if omitted)")
    p_req.add_argument("--angle", default="", help="Content angle")
    p_req.add_argument("--language", default="id", help="Content language (default: id)")
    p_req.add_argument("--duration", type=int, default=0, help="Target duration in seconds (60-120)")
    p_req.add_argument("--audience", default="", help="Target audience")
    p_req.add_argument("--tone", default="", help="Content tone")
    p_req.add_argument("--cta", default="", help="Call to action")
    p_req.add_argument("--chat-id", default="", help="Telegram chat ID")
    p_req.add_argument("--user-id", default="", help="Telegram user ID")
    p_req.add_argument("--no-telegram", action="store_true", help="Skip live Telegram notification")
    p_req.set_defaults(func=cmd_request)

    p_exec = sub.add_parser("execute-row", help="Execute video production from an existing CONTENT_QUEUE spreadsheet row or content_id")
    p_exec.add_argument("--row", type=int, default=0, help="Spreadsheet Row Number (e.g. 2 for EDU-0001)")
    p_exec.add_argument("--content-id", default="", help="Existing Content ID in spreadsheet (e.g. EDU-0001)")
    p_exec.add_argument("--chat-id", default="", help="Telegram chat ID")
    p_exec.add_argument("--user-id", default="", help="Telegram user ID")
    p_exec.add_argument("--no-telegram", action="store_true", help="Skip live Telegram notification")
    p_exec.set_defaults(func=cmd_execute_row)

    p_stat = sub.add_parser("status", help="Check live progress (%) and status of a Cimosphere content ID")
    p_stat.add_argument("--content-id", default="latest", help="Content ID (e.g. CIM-002 or 'latest')")
    p_stat.set_defaults(func=cmd_status)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
