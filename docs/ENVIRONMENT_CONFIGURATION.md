# ENVIRONMENT CONFIGURATION — CIMOSPHERE AI VIDEO FACTORY

All runtime configuration variables live in `.env` (never committed to Git). Placeholder templates are documented in `.env.example`.

---

## 1. Variable Reference

### Project Identity
| Variable | Default / Example | Description |
|---|---|---|
| `PROJECT_NAME` | `cimosphere-video-factory` | Project identifier |
| `APP_ENV` | `local` | Runtime environment (`local` / `production`) |
| `TIMEZONE` | `Asia/Jakarta` | Timezone used by n8n and worker timestamps |
| `PROJECT_ROOT` | `C:/Disk_O/real-project/n8n-studio` | Absolute path to the workspace root |

### n8n Orchestration
| Variable | Default / Example | Description |
|---|---|---|
| `N8N_BASE_URL` | `http://localhost:5678` | Base URL of the local n8n instance |
| `N8N_WEBHOOK_URL` | `http://localhost:5678/webhook/cimosphere/request` | Production request webhook URL |
| `N8N_STATUS_WEBHOOK_URL` | `http://localhost:5678/webhook/cimosphere/status` | Job status query webhook URL |
| `N8N_WEBHOOK_TOKEN` | `<secret>` | Shared header token (`X-Cimosphere-Token`) between Hermes and n8n |
| `N8N_API_KEY` | `<secret>` | n8n REST API key for workflow management |
| `N8N_ENCRYPTION_KEY` | *(optional)* | Custom n8n credential encryption key |

### 9Router LLM Provider
| Variable | Default / Example | Description |
|---|---|---|
| `AI_PROVIDER` | `9router` | LLM router provider identifier |
| `AI_ROUTER_BASE_URL` | `http://localhost:20128/v1` | 9Router OpenAI-compatible URL from Windows host |
| `AI_ROUTER_CONTAINER_URL` | `http://host.docker.internal:20128/v1` | 9Router URL reachable from inside the `n8n` Docker container |
| `AI_ROUTER_API_KEY` | `<secret>` | Active API key from 9Router (`apiKeys` SQLite table) |
| `AI_MODEL_SCRIPT` | `gemini/gemini-3.6-flash` | Primary model for Indonesian script & scene plan generation |
| `AI_MODEL_METADATA` | `gemini/gemini-3.5-flash-lite` | Fast model for lightweight tasks & connectivity checks |
| `AI_REQUEST_TIMEOUT` | `180` | Timeout in seconds for LLM requests |
| `AI_MAX_RETRIES` | `2` | Maximum automatic retries on transient LLM errors |

### Hermes Agent & Telegram Security
| Variable | Default / Example | Description |
|---|---|---|
| `HERMES_ENABLED` | `true` | Enables Hermes Agent integration |
| `HERMES_N8N_WEBHOOK_URL` | `http://localhost:5678/webhook/cimosphere/request` | Target n8n request webhook called by Hermes skill |
| `HERMES_N8N_STATUS_URL` | `http://localhost:5678/webhook/cimosphere/status` | Target n8n status webhook called by Hermes skill |
| `HERMES_N8N_WEBHOOK_TOKEN` | `<secret>` | Shared token sent in `X-Cimosphere-Token` header |
| `TELEGRAM_ALLOWED_USER_IDS` | `8918294614` | Comma-separated list of authorized Telegram user IDs |

### Google Sheets & Google Drive
| Variable | Default / Example | Description |
|---|---|---|
| `GOOGLE_SPREADSHEET_ID` | `<44-char ID>` | Google Spreadsheet ID (`CONTENT-FACTORY`) |
| `GOOGLE_SHEET_NAME` | `CONTENT_QUEUE` | Primary queue worksheet name |
| `SHEET_QUEUE` | `CONTENT_QUEUE` | Queue worksheet name used by n8n |
| `SHEET_SETTINGS` | `SETTINGS` | Settings worksheet name |
| `SHEET_RUN_LOG` | `RUN_LOG` | Operational audit log worksheet name |
| `GOOGLE_DRIVE_REVIEW_FOLDER_ID` | `15skgUfvAXFah-wo3LEGQKagbbwe-MylG` | Clean 33-char Drive folder ID for `REVIEW` (`01_REVIEW`) |
| `GOOGLE_DRIVE_APPROVED_FOLDER_ID` | `1SXQMv-TaiqefjdOSc3SpZn9wOHlqstFr` | Clean 33-char Drive folder ID for `APPROVED` (`02_APPROVED`) |
| `GOOGLE_DRIVE_ARCHIVE_FOLDER_ID` | `1hoydEZf9MTbVNcwYIZ1nO6yngpTfppKm` | Clean 33-char Drive folder ID for `ARCHIVED` (`03_ARCHIVE`) |

### Local Video Worker & Media Specs
| Variable | Default / Example | Description |
|---|---|---|
| `WORKER_HOST` | `127.0.0.1` | Bind host for the local video worker |
| `WORKER_PORT` | `3001` | Bind port for the local video worker |
| `WORKER_BASE_URL` | `http://host.docker.internal:3001` | Worker URL called from inside the `n8n` container |
| `WORKER_HOST_URL` | `http://127.0.0.1:3001` | Worker URL called from the Windows host |
| `WORKER_HEALTH_ENDPOINT` | `http://127.0.0.1:3001/health` | Health check URL |
| `VIDEO_WIDTH` | `1080` | Output video width in pixels |
| `VIDEO_HEIGHT` | `1920` | Output video height in pixels (9:16 vertical) |
| `VIDEO_FPS` | `30` | Output frame rate |
| `VIDEO_MIN_DURATION` | `60` | Minimum allowed video duration in seconds |
| `VIDEO_MAX_DURATION` | `120` | Maximum allowed video duration in seconds |
| `CHARACTER_NAME` | `Cimosphere` | Main character name |
| `CHARACTER_ASSET_DIRECTORY` | `C:/Disk_O/real-project/n8n-studio/assets/cimosphere` | Directory containing Cimosphere astronaut PNG/JPG/WebP assets |
| `VOICE_LANGUAGE` | `id-ID` | Voice synthesis language |
| `VOICE_REFERENCE_PATH` | *(empty or `.wav` path)* | Optional path to 44.1/48 kHz mono WAV reference for voice cloning |
| `VOICE_MODEL` | `id-ID-ArdiNeural` | Default Indonesian neural voice model |
| `RENDER_CONCURRENCY` | `1` | Simultaneous render jobs allowed (kept at `1` for GTX 1050 4 GB) |
| `MAX_CONCURRENT_JOBS` | `1` | Maximum concurrent worker jobs |
| `RENDER_TIMEOUT_SECONDS` | `600` | Maximum render timeout in seconds |
| `MAX_RETRY` | `2` | Maximum automatic retries per stage |

### Lifecycle & Publishing Gates
| Variable | Default / Example | Description |
|---|---|---|
| `REQUIRE_APPROVAL` | `true` | Requires manual review in Google Drive before publishing |
| `KEEP_LOCAL_RENDER` | `true` | Preserves local MP4 and artifacts in `data/media/{content_id}/` |
| `PUBLISHING_ENABLED` | `false` | Master switch for automatic social publishing (disabled in MVP) |
| `YOUTUBE_ENABLED` | `false` | Automatic YouTube Shorts upload (disabled in MVP) |
| `TIKTOK_ENABLED` | `false` | Automatic TikTok Direct Post (disabled in MVP) |

