# WingOS — API Testing Engine Completion Report

**Date:** 2026-12-27  
**Repository:** https://github.com/Fullstack-Hardik/wingOS  
**Production URL:** https://wingoslive.vercel.app  
**Branch:** `main`

---

## 1. Executive Summary

This cycle audited, stabilized, and refactored the existing WingOS API Testing workspace without introducing duplicate modules or unstarted protocols (WebSocket/gRPC/CI/CD).

Key problems resolved:
1. **Critical Redirect / `Unexpected token R, "Redirecting..."` Error:** Fixed the blind `response.json()` call in `client/lib/api.mjs` with a centralized text-first decoder that handles `3xx` redirects, `204`/`HEAD`, empty bodies, plain-text redirect pages, and invalid JSON gracefully. Added structured `redirect` metadata to `server/api-runner.mjs`.
2. **Right-Side Icon Rail Navigation:** Replaced `.apiTopNav` (which pushed sidebar icons into the top header when collapsed) with a compact icon-only vertical rail on the **right side** (`.apiRightRail`) of the API Testing workspace.
3. **Genuine Sandboxed HTML Preview:** Upgraded static HTML preview to a securely sandboxed `<iframe sandbox="" srcDoc={...} />` viewport with Desktop / Tablet / Mobile size toggles and zero script/parent/cookie access.
4. **Table Visualization via `@tanstack/react-table`:** Replaced the manual HTML table in `Response.jsx` with `@tanstack/react-table` featuring sorting, filtering, pagination, and a nested array selector when JSON objects contain multiple arrays.
5. **Collections, History & Assertions:** Renamed "Postman templates" to **Collections** (`Import Collection` / `Export Collection`), aligned buttons evenly, grouped History by **Today / Yesterday / Earlier** with method filter pills and a **Clear request history?** confirmation dialog, and replaced terse assertion output with structured Expected / Actual / Reason cards.
6. **Restored Wing AI Card:** Refactored `InlineReview.jsx` to restore the subtle gradient WingOS AI card with a seamless inline editable prompt (no black textarea box), no redundant icons/instructions, and a consistent `Ask Wing AI` button.
7. **Empty States & Settings Alignment:** Replaced `"Select an endpoint URL"` with a centered **"Ready to inspect your API"** state, added a credential visibility toggle on Authorization inputs, and aligned all Settings rows horizontally.

---

## 2. Architecture Flow

```mermaid
flowchart LR
  A["Project Import (GitHub / Folder)"] --> B["API Discovery (model.mjs endpoints)"]
  B --> C["Request Builder (ApiTestingWorkspace.jsx)"]
  C --> D["Validation (apiTarget + Zod)"]
  D --> E["Transport (transport.mjs: Server / Browser)"]
  E --> F["Safe Runner (server/api-runner.mjs + SSRF Guard)"]
  F --> G["Centralized Decoder (client/lib/api.mjs + preview.mjs)"]
  G --> H["Response Viewer (Response.jsx + @tanstack/react-table + Recharts)"]
  H --> I["Assertions (Structured Expected/Actual/Reason)"]
  H --> J["AI Review (InlineReview.jsx + /api/ai/repair)"]
  H --> K["History & Dashboard Sync"]
```

---

## 3. Library Usage Report

| Library | Version | Active Import Locations | Responsibility | Status |
|---|---|---|---|---|
| `@tanstack/react-table` | `^8.21.3` | `client/features/api-testing/Response.jsx`, `client/components/DataTable.jsx` | Sortable, filterable, paginated response table | Actively Used (Newly Wired) |
| `bson` | `^7.4.0` | `client/features/api-testing/preview.mjs` | Lazy-loaded BSON / Extended JSON decoding | Retained |
| `highlight.js` | `^11.13.0` | `client/features/api-testing/Response.jsx` | Lightweight read-only syntax highlighting | Retained |
| `marked` | `^18.4.4` | `client/features/api-testing/Response.jsx` | Markdown preview rendering | Retained |
| `parse5` | `^8.1.1` | `client/features/api-testing/Response.jsx`, `server/*` | Safe HTML fragment parsing | Retained |
| `yaml` | `^2.9.1` | `client/features/api-testing/Response.jsx` | YAML parsing (`maxAliasCount: 0`) | Retained |
| `recharts` | `^3.11.3` | `client/features/api-testing/Response.jsx`, `AuditDashboard.jsx` | Line, Bar, and Latency charts | Retained |
| `lucide-react` | `1.96.0` | All UI components | Consistent iconography | Retained |
| `zod` | `4.6.7` | `server/index.mjs` | Request/input schema validation | Retained |
| `better-auth` | `1.7.31` | `server/index.mjs` | Session & OAuth management | Retained |
| `mongodb` | `^7.10.1` | `server/db.mjs` | Persistent projects/reports/history | Retained |

No new third-party dependencies were added. Only existing lockfile packages were synced locally via `npm install`.

---

## 4. Bug Fix Report

### Bug 1: `Unexpected token R, "Redirecting..." is not valid JSON`
- **Root Cause:** `client/lib/api.mjs` called `response.json()` unconditionally, crashing whenever a proxy/auth/platform returned a `3xx` redirect or plain-text `"Redirecting..."` body.
- **Affected Files:** `client/lib/api.mjs`, `server/api-runner.mjs`, `client/features/api-testing/Response.jsx`.
- **Solution:** Implemented text-first response decoding in `api.mjs` (handles `3xx`, `204`, `HEAD`, empty body, non-JSON/redirect text, invalid JSON). Added structured `redirect` metadata in `server/api-runner.mjs` and a clear `.labRedirectBanner` in `Response.jsx`.

### Bug 2: Sidebar Icons Moving to Top Header in API Testing
- **Root Cause:** `ProjectWorkspace.jsx` switched `.wsBody` to `.apiTopNav` when `section === "api-testing" && !sidebarOpen`.
- **Affected Files:** `client/components/ProjectWorkspace.jsx`, `client/features/api-testing/workspace.css`.
- **Solution:** Replaced `.apiTopNav` with `.apiRightRail` — a compact icon-only vertical rail on the **right side** with active indicator and tooltips.

### Bug 3: Static HTML Preview Stripping All CSS/Layout
- **Affected Files:** `client/features/api-testing/Response.jsx`, `client/features/api-testing/workspace.css`.
- **Solution:** Rendered returned HTML inside `<iframe sandbox="" referrerPolicy="no-referrer" srcDoc={text} />` with Desktop / Tablet / Mobile viewport width controls.

### Bug 4: Immediate History Deletion & Terse Test Output
- **Affected Files:** `client/features/api-testing/ApiTestingWorkspace.jsx`, `client/features/api-testing/Response.jsx`.
- **Solution:** Added confirmation dialog (**"Clear request history?"**), Today/Yesterday/Earlier grouping with method filter pills, and structured Expected/Actual/Reason assertion cards.

---

## 5. Security Report

- **SSRF Protection:** `server/api-runner.mjs` enforces `validateOutboundUrl` and socket-level `publicLookup` blocking private/reserved/metadata IPs.
- **Safe Redirects:** Redirects are returned manually (`followed: false`) so credentials/Authorization headers are never forwarded across origins.
- **Credential Hygiene:** Auth tokens are masked by default with explicit toggle, excluded from saved collections, history, URLs, and AI prompts.
- **Sandboxed Preview:** Static HTML preview uses `sandbox=""` (blocks scripts, forms, same-origin cookies, localStorage, and parent DOM access).
- **Safe Header Filtering:** Hop-by-hop, `cookie`, `host`, `x-forwarded-*`, `proxy-*`, and `sec-*` headers are stripped on server execution.

---

## 6. Testing & Verification

### Automated Unit & Security Tests
Command: `cd server && node --test tests/api-runner.test.mjs tests/api-workspace.test.mjs tests/local-imports.test.mjs tests/net-guard-regression.test.mjs`
- **Result:** `15 / 15 passed, 0 failed` (919 ms).

### Full Server Test Suite (Baseline)
- `49 / 51 passed`, `1 skipped` (Chromium not installed locally), `1 pre-existing environment failure` (`accounts.test.mjs` — `helmet` lookup timeout outside API testing runner).

---

## 7. Next Development Roadmap (Out of Scope for This Cycle)
- WebSocket / Server-Sent Events interactive client
- gRPC / Protobuf testing
- CI/CD automated collection runner triggers
- Optional live Playwright-rendered HTML preview session
