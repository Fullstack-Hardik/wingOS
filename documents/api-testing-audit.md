# WingOS — API Testing Architecture Audit

**Date:** 2026-12-27  
**Scope:** Existing API Testing workspace, backend proxy runner, source explorer, response decoder, visualizations, collections, history, AI review, and toast notifications.

---

## 1. File & Component Inventory

| Feature | File | Component / Export | Supporting Endpoint | Status | Notes |
|---|---|---|---|---|---|
| API Testing Workspace | `client/features/api-testing/ApiTestingWorkspace.jsx` | `ApiTestingWorkspace`, `RequestWorkspace` | `POST /api/proxy-request` | Partial | Tabs, params, auth, headers, body, scripts, assertions, settings exist. Needs UI polish, structured test results, history confirmation dialog, richer empty state, right-side rail placement. |
| File & API Explorer | `client/features/api-testing/Explorer.jsx` | `Explorer`, `Branch` | `GET /api/github/repos`, `POST /api/github/file` | Partial | Real folder tree exists; needs smooth collapse/expand animation, consistent Source Code feel, active file highlight, pagination indicator, method colors for HEAD/OPTIONS. |
| Request Transport | `client/features/api-testing/transport.mjs` | `sendOnce` | `POST /api/proxy-request` (server) / Fetch (browser) | Partial | Does not replay across transports (good). Needs structured redirect metadata and clearer error classification. |
| Response Preview Decoder | `client/features/api-testing/preview.mjs` | `readPreview`, `decodePreview` | — | Working | Streams up to 64 KiB, Base64 + BSON EJSON decoding via `bson`. |
| Response Viewer & Charts | `client/features/api-testing/Response.jsx` | `Response`, `Code`, `Visual`, `Preview` | — | Partial | `Code` uses `highlight.js`. `Preview` strips all HTML layout into inert text elements instead of sandboxed iframe viewport. `Visual` uses hand-rolled `<table>` instead of `@tanstack/react-table` and lacks nested array selector. |
| Data Models & Helpers | `client/features/api-testing/model.mjs` | `METHODS`, `bodyTypes`, `detectFormat`, `treeFor`, `endpoints`, `rowsFor`, `bytesText`, `pathKeys`, `fillPath`, `parseChecks` | — | Working | Needs nested array key discovery helper for `Visual`, and richer endpoint metadata (source file, auth/params hints). |
| Collections Import/Export | `client/features/api-testing/collections.mjs` | `exportTemplates`, `importTemplates` | — | Partial | Postman v2.1 safe subset. UI still calls them "templates" instead of Collections. |
| API Testing Styles | `client/features/api-testing/workspace.css` | `.labShell`, `.labDesk`, `.labSide`, `.labResult`, etc. | — | Partial | Moves sidebar icons to top header when collapsed (`.apiTopNav`) instead of right-side vertical icon rail. |
| Internal API Client | `client/lib/api.mjs` | `api`, `analysisJob`, `auditJob`, `trackJob` | `/api/*` proxy | Buggy | Calls `response.json()` blindly without inspecting `content-type` or `3xx` redirect status, causing `"Unexpected token R, \"Redirecting...\" is not valid JSON"`. |
| Next.js API Proxy | `client/app/api/[...path]/route.js` | `forward` | `backendOrigin()` | Working | Preserves cookies & `redirect: "manual"`. Returns 503 JSON on upstream timeout/unreachable. |
| Server API Runner | `server/api-runner.mjs` | `withSlot`, `executeServerApiRequest` | `POST /api/proxy-request` | Working | Enforces SSRF guard (`validateOutboundUrl`, `publicLookup`), blocks hop-by-hop/cookie headers, 64 KiB cap, 15s timeout. Should return structured `redirect` metadata on `3xx`. |
| Inline AI Review | `client/components/InlineReview.jsx` | `InlineReview` | `POST /api/ai/repair` | Needs Refactor | Uses black `<textarea>` with redundant instruction copy and redundant AI icon/close button. Should restore WingOS AI card design with inline editable prompt. |
| Workspace Shell | `client/components/ProjectWorkspace.jsx` | `ProjectWorkspace` | `/api/projects/*` | Partial | Switches to `.apiTopNav` when sidebar collapsed in API Testing. Needs right-side compact icon rail instead. |

---

## 2. Dependency Audit

### Actively Used in API Testing
- **`@tanstack/react-table` (`^8.21.3`)**: Installed in `client/package.json` — **not yet used** in `Response.jsx` table view (should be integrated).
- **`bson` (`^7.4.0`)**: Actively used via dynamic `import("bson")` in `preview.mjs` for BSON / Extended JSON.
- **`highlight.js` (`^11.13.0`)**: Actively used in `Response.jsx` for lightweight read-only syntax highlighting.
- **`marked` (`^18.4.4`)**: Actively used in `Response.jsx` for Markdown preview.
- **`parse5` (`^8.1.1`)**: Actively used in `Response.jsx` for safe fragment parsing.
- **`yaml` (`^2.9.1`)**: Actively used in `Response.jsx` for YAML parsing (`maxAliasCount: 0`).
- **`recharts` (`^3.11.3`)**: Actively used in `Response.jsx` for Line, Bar, and Latency charts.
- **`lucide-react` (`1.96.0`)**: Actively used across all UI components.
- **`zod` (`4.6.7`)**, **`helmet` (`8.3.1`)**, **`better-auth` (`1.7.31`)**, **`mongodb` (`^7.10.1`)**: Actively used in `server/index.mjs`.

### Retained Without Duplication
- **CodeMirror (`@uiw/react-codemirror` + langs)**: Used in `CodeViewer.jsx`.
- **Node Test Runner (`node:test`)**: Used in `server/tests/*.test.mjs`. `api-runner.test.mjs` and `api-workspace.test.mjs` pass 11/11.

---

## 3. Critical Bugs Identified

1. **`Unexpected token R, "Redirecting..." is not valid JSON`**:
   - **Root cause**: `client/lib/api.mjs` calls `response.json()` unconditionally. When an intermediary/auth/proxy layer returns a `3xx` redirect or plain-text `"Redirecting..."` response, `response.json()` throws a raw `SyntaxError`.
   - **Fix**: Implement safe centralized text-first response decoding in `client/lib/api.mjs` (detects `3xx`, HTML, plain text, invalid JSON), and return structured `redirect` metadata from `server/api-runner.mjs`.

2. **Collapsed Sidebar Moves to Top Header (`apiTopNav`)**:
   - **Root cause**: `ProjectWorkspace.jsx` applies `apiTopNav` when `section === "api-testing" && !sidebarOpen`.
   - **Fix**: Replace with a compact icon-only vertical rail on the **right side** (`apiRightRail`) with hover tooltips and active highlighting, keeping the top header clean for request tabs and project controls.

3. **HTML Preview Strips All Layout**:
   - **Root cause**: `Response.jsx` strips `<style>` and attributes via `parseFragment`.
   - **Fix**: Add a securely sandboxed `<iframe sandbox="" srcDoc={...} />` viewport (no scripts, no same-origin, no cookies/localStorage access) with Desktop / Tablet / Mobile viewport width toggles and a clear static-preview badge.

4. **Table Visualization Not Using `@tanstack/react-table` & Missing Array Selector**:
   - **Fix**: Upgrade `Visual` table mode to use `@tanstack/react-table` with sorting, filtering, pagination, and a selector when JSON objects contain multiple nested arrays.

5. **Immediate History Deletion & Terse Test Results**:
   - **Fix**: Add a confirmation modal before clearing history, group history by Today / Yesterday / Earlier with filters, and replace terse `Status === 200 · 302` output with clear expected/actual/reason test result cards.

6. **AI Review Card & Copy Cleanup**:
   - **Fix**: Restore subtle gradient WingOS AI card styling with inline editable prompt (no black textarea box), remove redundant instructions/icons/close button, rename "Postman templates" to "Collections", upgrade response empty state to "Ready to inspect your API", and align Settings controls horizontally.
