# WingOS Virtual Browser Traffic Engine — Setup Guide (Windows & Docker)

## 1. Local Development (Windows)
Requirements:
- Node.js `>=22.19` (Lighthouse 13.x + built-in `node:sqlite`)
- Google Chrome, Microsoft Edge, or Playwright Chromium

Install from **repository root** (single root workspace `package-lock.json`):
```powershell
npm install
npx playwright install chromium   # optional if Chrome/Edge is already installed
```

Start WingOS locally:
```powershell
npm run start
```
- Backend API: `http://127.0.0.1:4000`
- Frontend: `http://localhost:3000`
- Queue mode defaults to **bounded in-process** when `REDIS_URL` is unset.

## 2. Optional: Enable Admin API Health Center
Add your verified login email to `server/.env`:
```env
ADMIN_EMAILS=you@example.com
```
Non-admin accounts receive HTTP `403` from `/api/admin/api-health`.

## 3. Optional: Enable Grafana k6 Hybrid Tests
k6 uses its own Go-based runtime (it is **not** an npm package).
- Windows (winget): `winget install GrafanaLabs.k6 --source winget`
- Verify: `k6 version`
- WingOS automatically detects `k6` on `PATH` and exposes it inside `Traffic Testing → Hybrid (k6 + Browser)`.

## 4. Optional: Enable Redis + BullMQ & Docker Worker
Using `docker-compose.yml` from repository root:
```powershell
docker compose up --build
```
This launches:
- `redis` (`redis:7-alpine`) on port `6379`
- `wingos-worker` (Playwright/Chromium sandboxed worker container) connected via `REDIS_URL=redis://redis:6379`

## 5. Environment Variables (No Secrets Shown)
- `REDIS_URL` — Optional Redis connection string for BullMQ mode
- `TRAFFIC_MAX_CONCURRENCY` — Default `4`
- `TRAFFIC_MAX_SESSIONS` — Default `20`
- `TRAFFIC_MAX_DURATION_SEC` — Default `120`
- `TRAFFIC_MAX_PROTOCOL_VUS` — Default `10`
- `CHROME_PATH` — Optional explicit Chrome/Chromium path for Lighthouse
- `BROWSER_WS_ENDPOINT` — Optional remote CDP WebSocket URL
