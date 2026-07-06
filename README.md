# OpenGPT — Local AI Chat

A self-hosted AI chat application powered by [Ollama](https://ollama.com). Runs entirely on your own machine — no data leaves your network.

---

## Table of Contents

1. [Overview](#1-overview)
2. [Architecture](#2-architecture)
3. [Prerequisites](#3-prerequisites)
4. [Project Structure](#4-project-structure)
5. [Configuration](#5-configuration)
6. [Running with Docker (Recommended)](#6-running-with-docker-recommended)
7. [Running Locally (Development)](#7-running-locally-development)
8. [First-Time Setup](#8-first-time-setup)
9. [Access Roles](#9-access-roles)
10. [API Reference](#10-api-reference)
11. [Features](#11-features)
12. [Logs](#12-logs)
13. [Troubleshooting](#13-troubleshooting)

---

## 1. Overview

OpenGPT is a full-stack chat UI for local LLMs:

- **Frontend** — Vanilla JS SPA served by nginx
- **Backend** — FastAPI proxy between the UI and Ollama
- **Auth** — SQLite-backed access key system with `admin` and `user` roles
- **Voice** — Full two-way voice conversation mode (Friday assistant persona)

---

## 2. Architecture

```
Browser
  │
  ├── GET /           → nginx → frontend/index.html
  ├── GET /src/*.js   → nginx → frontend static files
  │
  └── POST /api/*     → nginx → backend:8000 (FastAPI)
                                      │
                                      └── Ollama (host:11434)
```

- nginx listens on **port 80**
- FastAPI runs on **port 8000** (internal, not exposed to host)
- Ollama runs directly on the **host machine** (not in Docker)
- Chat responses stream as **NDJSON** with `proxy_buffering off`

---

## 3. Prerequisites

### Required

| Tool | Version | Install |
|---|---|---|
| Docker | 24+ | https://docs.docker.com/get-docker/ |
| Docker Compose | v2 (included with Docker Desktop) | Included with Docker |
| Ollama | Latest | https://ollama.com/download |

### Verify installs

```bash
docker --version
docker compose version
ollama --version
```

### Pull at least one model in Ollama

```bash
# Recommended starting models
ollama pull llama3.2        # 2GB, fast
ollama pull mistral         # 4GB, balanced
ollama pull llama3.1:8b     # 5GB, best general quality

# Verify models are available
ollama list
```

---

## 4. Project Structure

```
local-ai/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, lifespan, startup
│   │   ├── config.py            # Settings (env vars)
│   │   ├── auth.py              # SQLite key auth, role enforcement
│   │   ├── logger.py            # JSON structured logging
│   │   ├── middleware/
│   │   │   └── request_log.py   # HTTP request logging middleware
│   │   ├── routers/
│   │   │   ├── chat.py          # POST /chat — streaming response
│   │   │   ├── models.py        # GET/POST/DELETE /models
│   │   │   └── admin.py         # GET/POST/DELETE /admin/keys
│   │   └── schemas/
│   │       ├── chat.py          # ChatRequest schema
│   │       └── models.py        # PullRequest schema
│   ├── requirements.txt
│   └── Dockerfile
│
├── frontend/
│   ├── index.html
│   ├── style.css
│   ├── src/
│   │   ├── main.js              # App entry point
│   │   ├── chat.js              # Send message, stream response, stop
│   │   ├── auth.js              # Login, key validation, role badge
│   │   ├── api.js               # fetch wrappers for all API calls
│   │   ├── models.js            # Model selector, pull, delete
│   │   ├── keys.js              # Key management UI (admin only)
│   │   ├── settings.js          # System prompt, temperature, top-p, etc.
│   │   ├── threads.js           # Chat thread list, save/load
│   │   ├── storage.js           # localStorage helpers
│   │   ├── state.js             # Shared app state
│   │   ├── ui.js                # DOM helpers, token stats, scroll
│   │   ├── voice.js             # One-shot mic button (STT)
│   │   └── voice-mode.js        # Full voice conversation mode (TTS + STT)
│   └── Dockerfile
│
├── nginx/
│   └── nginx.conf               # Reverse proxy, streaming, security headers
│
├── data/                        # Persisted SQLite database (git-ignored)
│   └── keys.db                  # Access keys (auto-created on first run)
│
├── logs/                        # Log files (git-ignored)
│   ├── backend/
│   │   ├── application.log      # All app events (JSON)
│   │   └── access.log           # HTTP requests (JSON)
│   └── nginx/
│       ├── access.log           # nginx access log (JSON)
│       └── error.log            # nginx errors
│
├── docker-compose.yml
├── .env                         # Environment variables (see below)
├── README.md
└── FINE_TUNING_GUIDE.md         # Guide for training custom models
```

---

## 5. Configuration

Create a `.env` file in the project root:

```env
# URL to your Ollama instance
# Default: http://host.docker.internal:11434 (Ollama on your Mac/Linux host)
OLLAMA_URL=http://host.docker.internal:11434

# Seed the first admin key on startup.
# Set this once, then manage all keys through the UI.
# This key is idempotent — safe to keep in .env after first run.
ADMIN_KEY=sk-your-secret-admin-key-here
```

### Environment Variables Reference

| Variable | Default | Description |
|---|---|---|
| `OLLAMA_URL` | `http://host.docker.internal:11434` | Ollama API base URL |
| `ADMIN_KEY` | *(empty)* | Seeds an admin key into the DB on startup |
| `DEV_CORS` | `false` | Enable CORS for all origins (development only) |
| `LOG_DIR` | `/app/logs` | Log output directory inside container |
| `DATA_DIR` | `/app/data` | SQLite DB directory inside container |

> **Note:** `ADMIN_KEY` is idempotent. If the key already exists in the DB it won't be duplicated. If it was revoked it will be re-activated. Safe to leave in `.env` permanently.

---

## 6. Running with Docker (Recommended)

### Start everything

```bash
cd local-ai
docker compose up --build -d
```

### Check services are running

```bash
docker compose ps
```

Expected output:
```
NAME              STATUS    PORTS
local-ai-backend-1    Up      8000/tcp
local-ai-frontend-1   Up      0.0.0.0:80->80/tcp
```

### Open in browser

```
http://localhost
```

Enter your `ADMIN_KEY` when prompted.

### Stop

```bash
docker compose down
```

### Rebuild only one service

```bash
# Rebuild and restart only the backend
docker compose up --build -d backend

# Rebuild and restart only the frontend
docker compose up --build -d frontend
```

### View live logs

```bash
# All services
docker compose logs -f

# Backend only
docker compose logs -f backend

# Frontend (nginx) only
docker compose logs -f frontend
```

---

## 7. Running Locally (Development)

Use this if you want to develop without Docker.

### Backend

**Requirements:** Python 3.11+

```bash
cd local-ai/backend

# Create and activate virtual environment
python -m venv .venv
source .venv/bin/activate        # macOS/Linux
# OR
.venv\Scripts\activate           # Windows

# Install dependencies
pip install -r requirements.txt

# Set environment variables
export OLLAMA_URL=http://localhost:11434
export ADMIN_KEY=sk-your-admin-key
export DEV_CORS=true             # Required for local frontend dev
export LOG_DIR=./logs
export DATA_DIR=./data

# Create required directories
mkdir -p logs data

# Run the dev server (auto-reload on file changes)
uvicorn app.main:app --reload --port 8000
```

Backend is now running at `http://localhost:8000`.

API docs (auto-generated by FastAPI):
- Swagger UI: `http://localhost:8000/docs`
- ReDoc: `http://localhost:8000/redoc`

### Frontend

The frontend is plain HTML/CSS/JS — no build step needed.

**Option A: Python simple server**
```bash
cd local-ai/frontend
python -m http.server 3000
# Open http://localhost:3000
```

**Option B: VS Code Live Server**
Install the Live Server extension, right-click `index.html` → Open with Live Server.

**Option C: npx serve**
```bash
cd local-ai/frontend
npx serve -p 3000
```

> When running locally, the frontend calls `/api/*`. You need to either:
> - Set `DEV_CORS=true` on the backend and update `frontend/src/api.js` to use `http://localhost:8000` as the base URL, or
> - Run nginx locally to proxy `/api/` → `localhost:8000`

---

## 8. First-Time Setup

### Step 1 — Set your admin key

In `.env`:
```env
ADMIN_KEY=sk-myadminkey123
```

### Step 2 — Start the stack

```bash
docker compose up --build -d
```

### Step 3 — Open the app

Go to `http://localhost` and enter `sk-myadminkey123`.

### Step 4 — Select a model

Click the model dropdown in the header. If no models appear:
1. Click **Models** (admin button in header)
2. Type a model name (e.g. `llama3.2`) in the pull field
3. Click **Pull** — wait for download to complete
4. Reload the model dropdown

### Step 5 — Create user keys (optional)

Click **Keys** → **Generate** → select role `user` → copy the key and share it with other users.

---

## 9. Access Roles

| Feature | User | Admin |
|---|---|---|
| Chat | Yes | Yes |
| Switch models | Yes | Yes |
| Model settings (temp, top-p) | Yes | Yes |
| Voice mode (Friday) | No | Yes |
| Pull / delete models | No | Yes |
| Manage access keys | No | Yes |

Keys are stored in `data/keys.db` (SQLite). The file persists across container restarts via the Docker volume mount `./data:/app/data`.

---

## 10. API Reference

All API endpoints are prefixed with `/api/` when going through nginx (e.g. `http://localhost/api/chat`). When calling the backend directly: `http://localhost:8000/chat`.

All endpoints require an `Authorization: Bearer <key>` header except `/auth/validate`.

### Auth

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/auth/validate` | None | Validate a key, returns role and name |

```json
// POST /auth/validate
// Body:
{ "key": "sk-..." }

// Response:
{ "valid": true, "role": "admin", "name": "Initial Admin" }
```

### Chat

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/chat` | User | Stream a chat response (NDJSON) |

```json
// POST /chat
// Body:
{
  "model": "llama3.2",
  "message": "Hello!",
  "history": [
    { "role": "user", "content": "Hi" },
    { "role": "assistant", "content": "Hello!" }
  ],
  "system_prompt": "You are Friday...",
  "options": {
    "temperature": 0.7,
    "top_p": 0.9,
    "top_k": 40,
    "repeat_penalty": 1.1
  }
}

// Streaming response (one JSON per line):
{"type": "token", "content": "Hello"}
{"type": "token", "content": " there"}
{"type": "stats", "prompt_tokens": 12, "response_tokens": 45, "tokens_per_sec": 23.4, "elapsed_ms": 1923}
```

### Models

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/models` | User | List installed models |
| GET | `/models/{name}/info` | User | Get model context length |
| POST | `/models/pull` | Admin | Pull a model from Ollama registry (streaming) |
| DELETE | `/models/{name}` | Admin | Delete an installed model |

### Admin — Keys

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/admin/keys` | Admin | List all active keys |
| POST | `/admin/keys` | Admin | Generate a new key |
| DELETE | `/admin/keys/{id}` | Admin | Revoke a key |

```json
// POST /admin/keys
// Body:
{ "name": "Alice", "role": "user" }

// Response (key shown only once):
{ "id": "uuid", "name": "Alice", "key": "sk-...", "role": "user", "created_at": "..." }
```

---

## 11. Features

### Chat
- Multi-turn conversations with full history
- Multiple chat threads (saved to localStorage)
- Stop response mid-stream — partial response preserved
- Token stats per response (prompt tokens, response tokens, tokens/sec)
- Context usage bar (tracks total tokens vs model context length)

### Models
- Switch models on the fly
- Pull new models from Ollama registry with live progress
- Delete installed models (admin only)

### Settings
- System prompt (per-session, with Friday default)
- Temperature, Top P, Top K, Repeat Penalty sliders

### Voice — Mic Button (One-Shot STT)
- Click the 🎙 button inside the input box
- Speak your message
- Transcript fills the input — edit if needed, then send manually
- Works in any modern browser with Web Speech API support

### Voice Mode — Friday (Full Conversation)
- Admin only — click the 🔊 button to enter
- Hands-free loop: AI speaks → you talk → AI speaks...
- Friday greets you by time of day
- AI responses are spoken via TTS sentence-by-sentence as they stream
- Tap the orb to interrupt AI speech and speak immediately
- Say "switch to text mode", "text mode", or "exit voice mode" to exit
- Echo cancellation prevents the mic from picking up TTS output
- Microphone is only accessed when voice mode is activated

### Auth
- Access key login (stored in `localStorage`)
- Role-based UI (admin buttons hidden for user role)
- Auto-logout on revoked/invalid key

### Mobile
- Responsive layout (sidebar overlay on mobile)
- Safe area padding for iPhone home indicator
- `100dvh` height (fixes Safari browser chrome overlap)

---

## 12. Logs

All logs are JSON-structured and written to the `logs/` directory.

| File | Content |
|---|---|
| `logs/backend/application.log` | All app events: startup, chat completions, key generation, errors |
| `logs/backend/access.log` | HTTP requests to the backend |
| `logs/nginx/access.log` | HTTP requests to nginx (JSON format) |
| `logs/nginx/error.log` | nginx errors |

### Sample application.log entry

```json
{
  "ts": "2026-06-30T10:23:01.123Z",
  "level": "INFO",
  "msg": "chat_complete",
  "model": "llama3.2",
  "prompt_tokens": 142,
  "response_tokens": 87,
  "tokens_per_sec": 24.3,
  "elapsed_ms": 3578
}
```

---

## 13. Troubleshooting

### "Ollama not reachable" error

```bash
# Make sure Ollama is running on the host
ollama serve

# Verify it's accessible
curl http://localhost:11434/api/tags
```

On Linux, `host.docker.internal` may not resolve. Set the IP explicitly:
```env
OLLAMA_URL=http://172.17.0.1:11434
```
Or use the host network mode in docker-compose.yml.

### "Invalid or revoked access key"

- Make sure `ADMIN_KEY` is set in `.env` before running `docker compose up`
- Rebuild the backend after changing `.env`: `docker compose up --build -d backend`
- Clear your browser's localStorage: DevTools → Application → Local Storage → Clear

### No models in dropdown

```bash
# Check Ollama has models
ollama list

# If empty, pull one
ollama pull llama3.2
```

### Port 80 already in use

Change the host port in `docker-compose.yml`:
```yaml
ports:
  - "8080:80"   # Access at http://localhost:8080
```

### Voice mode not appearing

Voice mode button is admin-only. Make sure you're logged in with an admin key.

### Voice mode mic not working

- Browser must be served over HTTPS or localhost (Web Speech API restriction)
- Grant microphone permission when prompted
- Chrome/Edge recommended — Firefox has limited Web Speech API support
- Safari on iOS supported

### Container won't start — SQLite error

```bash
# Check permissions on the data directory
ls -la data/

# Fix permissions
chmod 755 data/
```

### Rebuild everything from scratch

```bash
docker compose down
docker compose build --no-cache
docker compose up -d
```
