# WingOS

Clean 2-folder architecture: **`server/`** (Backend API) + **`client/`** (Next.js Frontend).

```text
wingOS/
├── server/          Standalone Node.js backend API (port 4000) + server/.env
└── client/          Standalone Next.js 16 frontend (port 3000) + client/.env
```

## Security Model for `.env` Files
- **`server/.env`** holds ALL private API keys & secrets (`GROQ_PLANNER_API_KEY`, `GROQ_WRITER_API_KEY`, `RAPIDAPI_KEY`, `YOUTUBE_DATA_API_KEY`, `YOUTUBE_DOWNLOAD_API_KEY`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `DATABASE_URL` / `MONGODB_URI`).
- **`client/.env`** holds ONLY safe public settings (`API_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_GOOGLE_SEARCH_ENGINE_ID`). Next.js proxies `/api/*` straight to `server/`, so cookies stay same-origin and **zero secrets ever reach the browser bundle**.

## Local Development

Run backend and frontend in 2 terminals:

```sh
# Terminal 1 — Backend (http://localhost:4000)
npm run dev:server

# Terminal 2 — Frontend (http://localhost:3000)
npm run dev:client
```

Open [http://localhost:3000](http://localhost:3000). Local mode uses SQLite under `server/.wingos/` automatically.

## Branches
- **Debug Studio (`/workspace`)** — Projects (`local`/`staging`/`production`), built-in HTML SEO & security headers audit, API Runner (Server Proxy / Browser Direct), RapidAPI Postman Hub (`postman6.p.rapidapi.com`), Network/HAR import, Console bridge, Source Code route mapping (local folder & public GitHub repo), **Groq Dual-Agent AI (Planner → Writer)** with optional **Real-Time World & Tech News** (`real-time-news-data.p.rapidapi.com`), and saved snapshots.
- **Fullscreen Browser (`/browser`)** — Separate branch with embedded Google Programmable Search (`cx=73a4d030d06bf404f`) + live fullscreen Chromium (local Chrome auto via Playwright; optional `BROWSER_WS_ENDPOINT` on cloud). **No iframe for websites.**
- **YouTube Hub (`/youtube`)** — Separate branch with YouTube Data API v3 search, theater player, persistent queue, and `YOUTUBE_DOWNLOAD_API_KEY` download adapter.
- **Integrations (`/integrations`)** — Live connection status for every configured API.

## Verification

```sh
npm test
npm run build
```

## OAuth Callback URLs (Google & GitHub)
- `http://localhost:3000/api/auth/callback/google`
- `https://wingos-d6ld.onrender.com/api/auth/callback/google`
- `http://localhost:3000/api/auth/callback/github`
- `https://wingos-d6ld.onrender.com/api/auth/callback/github`
