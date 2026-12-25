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

Use Node 24 and run `npm ci` from the workspace root. Start the API and Next.js in two terminals.

```sh
# Terminal 1 — Backend (http://localhost:4000)
npm run dev:server

# Terminal 2 — Frontend (http://localhost:3000)
npm run dev:client
```

Open [http://localhost:3000](http://localhost:3000). Local mode uses SQLite under `server/.wingos/` automatically.

## Branches
- **Debug Studio (`/workspace`)** — Projects (`local`/`staging`/`production`), built-in HTML SEO & security headers audit, API Runner (Server Proxy / Browser Direct), RapidAPI Postman Hub (`postman6.p.rapidapi.com`), Network/HAR import, Console bridge, Source Code route mapping (local folder & public GitHub repo), **Groq Dual-Agent AI (Planner → Manager)** with optional **Real-Time World & Tech News** (`real-time-news-data.p.rapidapi.com`), and saved snapshots.
- **Fullscreen Browser (`/browser`)** — Separate branch with embedded Google Programmable Search (`cx=73a4d030d06bf404f`) + live fullscreen Chromium (local Chrome auto via Playwright; optional `BROWSER_WS_ENDPOINT` on cloud). **No iframe for websites.**
- **YouTube Hub (`/youtube`)** — Separate branch with YouTube Data API v3 search, theater player, persistent queue, and `YOUTUBE_DOWNLOAD_API_KEY` download adapter.
- **Tools (`/tools`)** groups Browser and YouTube outside the project workflow.

## Accounts and deployment

Google and GitHub are the only sign-in methods. The first successful callback creates an account. Password routes are disabled. Existing password records are preserved. Linking requires matching verified email addresses on both accounts. Production authentication starts and ends on https://wingoslive.vercel.app so the state and session cookies stay on one host. Register both exact production callbacks below.

Set these values only on the backend. Never commit an environment file.

- Set `BETTER_AUTH_URL` and `CLIENT_ORIGIN` to the exact browser-facing HTTPS origin. Use localhost on port 3000 for development. Register callbacks on that same origin.
- Set a persistent random `BETTER_AUTH_SECRET` of at least 32 characters in hosted environments.
- Set `MONGODB_URI` and optionally `MONGODB_DB` (defaults to wingos). Use a replica set with transaction support. Alternatively set a PostgreSQL `DATABASE_URL` and run `npm run db:init` before serving traffic.
- Better Auth owns user, account, session and verification data. WingOS stores owner-scoped projects, snapshots and rate limits in wing_projects, wing_reports and wing_limits. Local SQLite is under server/.wingos.
- For split deployments set the client's server-side `API_URL` to the backend HTTPS origin at build and runtime. For a combined deployment run `npm run build` then `npm start`. The internal API uses loopback port 4000.
- Provider flags indicate settings are present. Verify OAuth with a real callback and each API with a live request before declaring it operational.

## Inspection scope

The Home view summarizes up to 100 recent snapshots. Each project supports 50 reports. Local folders stay in the browser and support JSON export. The GitHub picker uses the linked account on the server to list public repositories, 50 at a time. No repository write scope is requested.

The AI indicators check model availability every 90 seconds while visible, using a 60-second server cache. They do not guarantee a successful generation. Manager uses the existing writer credentials.

Projects accept a URL, a public GitHub repository, or both. GitHub import reads up to 18 eligible JS/TS files per scan. Local folder import reads up to 300 within a 6 MB budget. Static route matches are candidates. Use Prepare to review an endpoint and fill parameters before sending a request.

For a local development app that allows embedding, add the Console tab's bridge before application scripts, then open the preview. Capture stops when you leave Console. The bridge reports viewport dimensions, pixel ratio, console warnings/errors, rejections and same-origin fetch metadata. For other sites import a sanitized HAR or paste reviewed logs. Wing AI runs on demand with your question, counts, failing HTTP methods, status codes and timings. Review questions before sending them to Groq.

## Verification

```sh
npm test
npm run build
```

## OAuth Callback URLs (Google & GitHub)
- `http://localhost:3000/api/auth/callback/google`
- `https://wingoslive.vercel.app/api/auth/callback/google`
- `http://localhost:3000/api/auth/callback/github`
- `https://wingoslive.vercel.app/api/auth/callback/github`

### HTTP-first website analysis

The default website analysis uses native HTTP, Parse5/Cheerio and Node TLS. It
records observed response status, response-header latency, sampled HTML/SEO
checks and certificate evidence. Chromium, Lighthouse and axe-core are
optional rendered checks: browser captures, Core Web Vitals lab measurements
and accessibility findings are **not measured** without the corresponding run.
Set `PLAYWRIGHT_INSTALL_BROWSER=true` on a worker only when browser installation
is needed, or configure an existing supported browser. The workspace distinguishes
observations from unmeasured data; a completed check is not a guarantee of a
healthy website. Repository package declarations require a repository or folder;
URL technology hints are not proof of private backend dependencies.

Vercel serves the same-origin `/api/*` proxy using server-side `API_URL` at
runtime. The analysis job is queued and polled rather than holding the proxy open
while the worker performs checks. Jobs run in-process; a backend restart may
require retrying an unfinished job.

### Optional React Bits Pro blocks

`client/components.json` configures the licensed registry. The current dashboard
uses original Recharts/CSS components, connected to real audit records. To
install the requested licensed components, set `REACTBITS_LICENSE_KEY` in your
local shell (or `client/.env.local`, never a public environment variable or a
committed file), then run from `client/`:

```sh
npx shadcn@latest add @reactbits-pro/stats-20 @reactbits-pro/stats-21 @reactbits-pro/stats-15 @reactbits-pro/stats-14
```

The Pro blocks require a compatible shadcn/Tailwind setup and a valid license;
the installed components must then be connected to the existing audit evidence.
No licensed block is included in this revision.
