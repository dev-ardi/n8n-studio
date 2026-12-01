# HERMES AGENT & TELEGRAM INTEGRATION

## 1. Existing Installation

- **Hermes Home:** `C:\Users\ardi\AppData\Local\hermes`
- **Version:** `0.23.0` (`hermes-gateway` daemon)
- **Telegram Connection:** Connected (`platforms.telegram.state = "connected"`)
- **Authorized Telegram User ID:** `8918294614` (`TELEGRAM_ALLOWED_USERS` / `TELEGRAM_ALLOWED_USER_IDS`)

The existing Telegram bot and Hermes gateway are preserved without modification to Telegram polling or webhook ownership.

---

## 2. Cimosphere Skill (`cimosphere-video`)

- **Installed Location:** `C:\Users\ardi\AppData\Local\hermes\skills\media\cimosphere-video\SKILL.md`
- **Helper Script:** `C:\Users\ardi\AppData\Local\hermes\skills\media\cimosphere-video\scripts\cimosphere_client.py`
- **Repository Mirror:** `services/hermes-skill/cimosphere-video/`

### Capabilities
1. Parses natural-language Indonesian video requests from Telegram (`topic`, `duration_sec` 60–120s, `audience`, `angle`, `language`, `tone`, `cta`).
2. Validates that the user ID matches `TELEGRAM_ALLOWED_USER_IDS`.
3. Submits an authenticated `POST` request to `http://localhost:5678/webhook/cimosphere/request` with header `X-Cimosphere-Token`.
4. Queries job progress via `GET http://localhost:5678/webhook/cimosphere/status?content_id=CIM-xxx`.

### Example CLI Invocation (Used by Hermes `terminal` tool)

```powershell
# Submit a new video production request
python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" request `
  --topic "Bagaimana AI Agent bekerja" `
  --duration 90 `
  --audience "Pemula" `
  --angle "Penjelasan untuk pemula" `
  --tone "Edukasi santai" `
  --cta "Ikuti Cimosphere untuk belajar AI"

# Check status of a queued/running job
python "C:/Users/ardi/AppData/Local/hermes/skills/media/cimosphere-video/scripts/cimosphere_client.py" status `
  --content-id "CIM-001"
```

