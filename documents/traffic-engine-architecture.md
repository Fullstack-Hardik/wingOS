# WingOS Virtual Browser Traffic Engine — Architecture

## Core Principles
1. **Strict separation** between **API Testing** (`client/features/api-testing/`) and **Virtual Traffic Testing** (`client/features/traffic-testing/`).
   - API requests run as single HTTP calls and are **never** counted as visitors or browser sessions.
   - Browser traffic tests spawn isolated Chromium `BrowserContext` instances via Playwright executing HTML, CSS, JavaScript, images, fonts, and permitted API calls.
2. **Honest metric semantics**:
   - Browser sessions ≠ page navigations ≠ HTTP requests ≠ human visitors.
   - Device profiles (desktop, tablet, mobile) are explicitly labeled as **emulated**.
   - Target server CPU, RAM, and DB metrics are never inferred or fabricated.
   - `INP` is never silently substituted with `TBT`.

## Backend Modules (`server/modules/traffic-testing/`)
- `validators/traffic.schema.mjs` — Zod schemas for target verification, 6 modes (`light`, `concurrent`, `gradual`, `endurance`, `journey`, `hybrid-k6`), blocked destructive actions, and conservative hard limits.
- `security/target-verifier.mjs` — Ownership verification (`HTTP /.well-known/wingos-verify.txt`, `DNS TXT _wingos-verify.<host>`, or local loopback runner), origin restriction, SSRF & DNS rebinding protection, private/metadata IP blocking.
- `engines/cdp.collector.mjs` — Per-context Chrome DevTools Protocol collector (network resources, redacted headers, cache status, console messages, navigation/paint timings, long tasks).
- `engines/playwright.engine.mjs` — Isolated Playwright browser context runner with independent cookies, `localStorage`, `sessionStorage`, emulated device viewport/UA/touch, cache toggle, JS execution verification, approved journey runner, and screenshot capture.
- `engines/k6.engine.mjs` — Optional Grafana k6 Go-runtime adapter for safe templated hybrid protocol load (no user JS injection).
- `queues/job-manager.mjs` — Queue adapter supporting BullMQ + Redis when `REDIS_URL` is reachable, with transparent bounded in-process fallback (`queueMode`), `AbortController` emergency stop, worker CPU/RAM telemetry, and SSE live streaming.
- `reports/traffic-report.mjs` — Real aggregation, threshold violation checks, JSON report builder, and RFC4180 CSV exporter.
- `controllers/traffic.controller.mjs` & `routes/traffic.routes.mjs` — Authenticated, project-scoped `/api/traffic/*` endpoints.

## Database Tables / Collections
Implemented across SQLite, PostgreSQL, and MongoDB in `server/db.mjs`:
- `wing_verified_targets`
- `wing_traffic_tests`
- `wing_traffic_samples`
- `wing_audit_logs`

## Execution State Machine
`DRAFT → QUEUED → RUNNING → COMPLETED`  
Also supports `FAILED`, `CANCELLING`, and `CANCELLED` with idempotent `idempotencyKey` protection.

## Deployment Separation
- Frontend stays on Vercel (no long-running Chromium inside serverless functions).
- Persistent backend/worker service runs in Docker (`server/Dockerfile.worker` + `docker-compose.yml`) with Redis and MongoDB/PostgreSQL.
