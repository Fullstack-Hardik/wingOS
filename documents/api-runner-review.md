# WingOS API Testing release review · 27 December 2026

Base commit 7dff003. This review covers the workspace request builder, Node API, outbound guard, session configuration, database pool, Render startup and sampled service metrics. Full deployment and browser acceptance are pending.

## Request lifecycle

The project workspace uses the existing authenticated POST /api/proxy-request. Better Auth resolves the session, then the user quota (40 per minute) and Zod validation run before admission. The endpoint is scoped to the signed-in user. It does not establish target ownership or enforce a per-project quota. No load generation belongs on this endpoint.

The runner permits two in-flight operations per owner and eight per Node process. Busy responses carry HTTP 429 and a two-second retry hint. No queue accumulates. Release happens in finally. A disconnected downstream response aborts the outbound request once the disconnect reaches Node. The 15 s abort timer starts before DNS validation but the initial resolver itself cannot be interrupted by this timer. There are no automatic retries.

Node HTTP and HTTPS use dedicated connections, a second address check during socket lookup, normal TLS hostname verification, manual redirects and identity encoding. This avoids reusing an unrelated socket and costs an extra connection handshake. The existing net guard blocks private addresses in hosted mode. Keep network-level egress restrictions in place independently. Browser mode rejects redirects and uses CORS without credentials. Server mode returns redirect statuses for inspection.

Headers are limited to 4,096 characters per value and 16 KiB in aggregate. Proxy, forwarding, framing and cookie headers are filtered. Oversized values fail rather than silently corrupting credentials. Responses drop Set-Cookie. Target HTTP errors remain inspectable. Transport failures return 502 and outbound deadline errors return 504. The ms field measures time through response headers, including validation in server mode. Body transfer time is excluded.

## Resource and library decisions

| Component | Responsibility | Cost or limit |
| --- | --- | --- |
| Helmet 8.3.1 | Response security policy for the proxy endpoint | Middleware instantiated once. No external calls. HSTS left to the HTTPS edge. |
| Node HTTP, HTTPS, DNS | Outbound transport and address validation | At most eight runner slots per process. DNS lookups and TLS consume time per call. |
| Node Buffer and browser Streams | Stop reading oversized response previews | 64 KiB per preview, up to 512 KiB of server preview buffers across eight operations. This excludes chunks, sockets, TLS, strings and JSON serialization. |
| Better Auth | Existing session identity | Existing session storage costs remain. No parallel JWT issuer or new signing key. |
| Zod | Existing input validation | Existing 64 KiB request envelope, up to 60,000 body characters within that envelope. |
| MongoDB driver | Existing data access | Configured pool maximum 8 per server per client. No new proxy result writes. |
| Node crypto | Public monitoring SDK validator | One hash and one source string per process. Conditional requests can return 304. |
| Playwright and Lighthouse | Separate inspections | No browser launch by the HTTP runner. Profile audit workloads separately. |

No individual package CPU or RSS attribution was measured. Redis and BullMQ already appear in the manifest. No new queue was introduced. The previous executor was removed from integrations.mjs. No package removals were justified by the reviewed references.

## Data handling and configuration

Keep BETTER_AUTH_SECRET in Render secret settings or an ignored local server .env. The hosted configuration expects at least 32 characters. Never commit a real value. No secret was set or rotated. Target Bearer tokens belong in the Auth tab. Collection switching clears auth. New environment values are memory-only. Previous wingos_api_env_v2 entries may remain in browser storage. Review and remove old sensitive entries and rotate exposed credentials. Saved collections still contain literal URLs, params, bodies and some headers. Use variable placeholders and trusted devices. History and network summaries omit query strings. Project-scoped browser storage is not a credential vault.

Private responses remain no-store. The public SDK retains a five-minute cache lifetime with an added ETag. Browser previews stream into a bounded buffer. Truncation and omitted bodies are marked, and body assertions cannot pass on incomplete evidence. Non-identity encoded server responses are omitted. Browser mode cannot inspect manual redirect statuses.

## Render evidence and capacity

The service was configured for one free instance in Singapore with auto-deploy from main. The 24 Dec 00:00 to 27 Dec 04:30 UTC query at 1,800 second resolution returned 25 memory usage points. The highest returned point was 532,484,100 bytes at 25 Dec 15:00 UTC against a sampled limit of 536,870,900 bytes (99.18%). Only one CPU usage point was returned, 0.06657 CPU. The sampled CPU ceiling was 0.15. These sparse samples predate this change. Historical error logs included ERR_MODULE_NOT_FOUND on 25 Dec. They do not prove an out-of-memory crash.

Render service.mjs loads start-all.mjs, which runs the gateway, API and Next.js. Confirm whether Render still serves frontend traffic before removing Next.js. Set WINGOS_MEMORY_LOG=1 to emit API RSS, heap used, external and array-buffer bytes each minute. Remove the setting to stop. External includes array buffers. Compare with service memory at matching timestamps to investigate other processes. Never sum overlapping fields.

Capacity for 10,000 to 50,000 users remains unknown. At one second per request, eight occupied slots imply roughly eight completions per second before other constraints. This is arithmetic, not a benchmark. For an authorized staging fixture, measure idle, API-only and inspection-only phases separately. Increase concurrent sessions gradually and record accepted throughput, p95, 429, 5xx and memory recovery. Stop on sustained pressure or rising errors. Before adding replicas, coordinate quotas across instances and check total database connections. Do not replay writes or use production credentials.

## Verification and rollout

Local Node 24 checks passed for server syntax, three node:test cases using loopback fixtures, browser preview lengths 0, 1, 65536, 65537 and 1000000, JSX parsing and Helmet CSP, frame and MIME headers. Re-run node --test server/tests/api-runner.test.mjs from the repository root.

Before merging, run npm ci, npm test and npm run build in a full checkout. Check signed-out and signed-in requests, two accounts, SDK 304, slow cancellation, header limits, collection switching, login, SEO and network screens. Verify server and frontend deployed revisions after release. Revert the merge and redeploy prior revisions on regression. No schema migration is required. Staging, full build, Vercel identity, live Atlas metrics and production verification remain outstanding.
