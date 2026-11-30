# Deploying Sangha Bol

Sangha Bol builds to a static Vite bundle served by `server.mjs` (Node 22, zero runtime npm dependencies). It starts and runs a complete meeting with **no API keys** and **no database**.

## Environment variables

| Variable | Required | Purpose | Where read |
|---|---|---|---|
| `PORT` | No (default `8080`) | HTTP listen port | `server.mjs` |
| `SARVAM_API_KEY` | No | Optional Sarvam voice (Bulbul v3 TTS, Saaras v4 STT, and chat parse fallback). Without it, the app uses browser speech, recorded prompts, and the local parser/keypad. | `api.mjs` |
| `GEMINI_API_KEY` | No | Optional Gemini sentence-parsing backup (`gemini-3.5-flash-lite`, change with `GEMINI_MODEL`) when the local rules parser misses. Without it, the app falls back to Sarvam chat (if `SARVAM_API_KEY` is set) or the local rules parser and keypad. | `api.mjs` |
| `SYNC_DIR` | No (default `./data`) | Directory for optional multi-device sync JSON files | `sync.mjs` |
| `GEMINI_MODEL` | No (default `gemini-3.5-flash-lite`) | Gemini model for the parse backup | `api.mjs` |
| `SARVAM_CHAT_MODEL` | No (default `sarvam-105b-conversations`) | Sarvam chat model for the parse helper | `api.mjs` |
| `SARVAM_DAILY_LIMIT` | No (default no cap) | Most Sarvam calls per day (IST); past it the phone's own speech is used | `api.mjs` |
| `RENDER` | Set by Render | When `true`, the client IP comes from `X-Forwarded-For` | `server.mjs` |

Keys are read only from environment variables on the server, never sent to the browser, and never logged.

## 1. Local Docker (judge path)

```bash
docker compose up --build
```

Open `http://localhost:8080`. No keys are needed.

To enable optional voice/AI keys from your shell:

```bash
SARVAM_API_KEY=your_sarvam_key GEMINI_API_KEY=your_gemini_key docker compose up --build
```

To use another host port:

```bash
PORT=9090 docker compose up --build
```

The container checks `GET /healthz` (returns `200 ok`) and mounts `sync-data` on `/app/data`.

## 2. Local Node (no Docker)

Requires Node 20 or newer (Node 22 recommended):

```bash
npm ci
npm run build
PORT=8080 node server.mjs
```

On Windows PowerShell:

```powershell
npm ci
npm run build
$env:PORT = "8080"
node server.mjs
```

Open `http://localhost:8080`.

## 3. Free-host deploy on Render (`render.yaml`)

The repository includes `render.yaml` configured for Render's free web service tier:

- **Runtime:** `node`
- **Plan:** `free`
- **Build command:** `npm ci && npm run build`
- **Start command:** `node server.mjs`
- **Health check path:** `/healthz`

Steps:

1. Push your branch to GitHub.
2. In the Render dashboard, select **New +** -> **Blueprint** (or **Web Service**), connect the repository, and pick the branch.
3. Render reads `render.yaml` automatically. Leave `SARVAM_API_KEY` and `GEMINI_API_KEY` blank to run with zero keys, or paste them in the Render **Environment** tab if you want server-side Sarvam voice and Gemini parse backup.
4. Wait for the build and `/healthz` check to turn green, then open the generated `https://...onrender.com` URL.

Notes for Render free tier:

- **HTTPS is required for mic and SHA-256 chain:** Render provides HTTPS automatically, which enables both the Web Crypto record lock (`crypto.subtle`) and microphone access on Android Chrome.
- **PWA install and offline mode:** After the first load, the service worker (`public/sw.js`) caches the app shell, all screen chunks, and recorded prompts so keypad entry, saved books in IndexedDB, and reports work offline. Voice recognition still requires an internet connection, and the app displays an offline notice when disconnected.
- **Ephemeral disk for live sync:** On Render's free tier, the local filesystem (`./data`) is wiped on redeploy or spin-down. Primary books always live in each device's IndexedDB; only the optional "Use on another device" sync cache relies on `SYNC_DIR`. Attach a persistent disk (paid tier) or use Docker with a named volume if you need long-lived server sync storage.

## Try a payment correction

Use the sample group on the home screen. Select English for the labels below. The text box also accepts Telugu and Roman Telugu.

1. Select **Start meeting**, **All present**, then **Go to turns**.
2. Open **Type**. Enter `podupu 100, podupu 150` or `podupu 100 kattaledu` (did not pay 100 in savings). The app asks you to repeat the entry. The first member's payment stays unrecorded.
3. Enter `anni` to read back the first member's amounts due. Choose **Yes, save** to move to the second member.
4. Enter `vaayida 500 kaadu 400`. Check that the read-back says 400 for the instalment, then choose **Yes, save**.
5. For each remaining member, choose **All as due** and **Yes, save**. On the loans screen select **Close meeting**, then **Yes, lock**. Open **Reports** from Home to inspect the committed totals.

For an automatic walkthrough with no speech input, open [Play sample meeting](http://localhost:8080/?play). It uses a separate sample session and closes with a cash withdrawal of ₹4,850.

