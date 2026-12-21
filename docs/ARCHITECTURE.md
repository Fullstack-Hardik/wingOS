# Winx OS architecture and implementation contracts

## Product scope
An authorized site diagnostics tool, not a replacement operating system or offensive scanner. URL (public or localhost) + optional repository or selected folder + user instruction → evidence → planner → bounded execution of approved diagnostic tools → findings → optional patch proposal. No automatic code changes. One CLI command now; one dashboard action after backend integration.

```mermaid
flowchart TD
  U[User / React workspace] --> A[Express API: auth, RBAC, validation]
  A --> Q[Job queue / Redis]
  Q --> W[Isolated Playwright worker]
  A --> L[Paired local agent]
  L --> T[Authorized localhost / selected folder]
  W --> P[Authorized public site]
  A --> G[GitHub App read-only / source snapshot]
  W --> E[Redacted evidence]
  L --> E
  G --> E
  E --> M[Grok Planner]
  M --> R[Deterministic tool policy and budget]
  R --> X[Grok Executor: analysis and proposed fixes]
  X --> D[MongoDB findings and reports]
  D --> U
  A --> B[Admin audit and feature flags]
```

## Production stack (planned)
React + TypeScript + Vite or Next.js; Express API on a persistent server; MongoDB for users/jobs/reports; Redis queue; isolated Playwright containers; local Node agent with outbound authenticated connection; object storage for opt-in screenshots; Vercel static frontend. No browser worker in static Vercel deployment. Version dependencies via lockfiles and review licenses.

## API contract (planned, not implemented)
- POST /v1/projects: create project, URL + optional source reference; enforce membership.
- POST /v1/scans: create authorized scan with bounded profile and explicit approved origin; returns job ID.
- GET /v1/scans/:id: status, progress, findings; enforce project ownership on every query.
- GET /v1/scans/:id/events: authenticated SSE with sanitized messages.
- POST /v1/scans/:id/cancel: cancel job and kill worker.
- POST /v1/agents/pair: one-time expiring token, explicit local consent, revoke anytime.
- POST /v1/integrations/github/connect: GitHub App install flow; signed callbacks and repository selection.
- POST /v1/sources/folder: user-selected archive, quotas, path traversal/symlink protection; no arbitrary server path.
- POST /v1/scans/:id/ai: consent, budget, evidence review, sequential roles.
- GET /v1/admin/audit; PATCH /v1/admin/flags; POST /v1/admin/policies; POST /v1/admin/maintenance: admin only, recent re-auth, audit all writes. Maintenance blocks new jobs; existing jobs finish or cancel explicitly; recovery access remains.

## Models
User {id, email, role, createdAt}; Session {userId, hashedToken, expiresAt}; Project {ownerId, members, allowedOrigins, sourceRef}; Scan {projectId, status, profile, consentAt, startedAt, finishedAt, budget}; Finding {scanId, category, severity, observedEvidence, suspectedCause, confidence, suggestedFix, verification, sourceLocation}; Audit {actorId, action, resourceId, outcome, timestamp}; PolicyVersion {version, body, effectiveAt, authorId}; FeatureFlag {key, enabled, revision, editorId}; AgentPairing {ownerId, hashedCredential, expiry, revokedAt}. Index owner+createdAt, scan+severity, TTL short-lived sessions/evidence; immutable audit retention separate. Tenant isolation in DB query and job payload.

## Browser / source roadmap
Collect sanitized request timing/status, redirect chains, console, JS exceptions, DOM metadata, accessibility axe checks, performance Lighthouse, header/cookie attributes without values, optional screenshots and user-consented storage metadata only. Match source via build metadata/source maps and AST; inspect only selected text files with limits. No executing uploaded code, installing dependencies or following symlinks by default. GitHub snapshot pinned to commit SHA; folder scan stays local unless consented. A finding needs evidence, confidence and verification; never claim missing header is an exploit.

## Localhost / cloud
Hosted app cannot access a user's loopback. Local agent can offer limited explicit loopback discovery for common dev ports, list candidates and ask which to inspect. No LAN probing or background port scans. Browser extension/CDP session attach must be opt-in, read-only and restricted to selected tab; never expose debug port to public network. Local scanner in this version launches its own browser.

## Security gates before cloud launch
Validate HTTP(S), no URL credentials; block private/reserved IPs, cloud metadata and DNS rebinding on every network hop, including redirects/subresources/websocket connections; use network-level egress controls and isolated browser without host mounts, credentials or internal network access. Local agent is separate, loopback-only by default. Reject mutating methods; enforce request quotas, timeouts, cancellation, browser teardown, concurrency, domain authorization. GET can still have side effects: use dedicated test accounts/environments. Treat page/code/model outputs as untrusted; no raw model-to-shell, tool allowlist and schema validation; redact secrets; never upload private code automatically. Require explicit diff approval before future changes. Use secure cookies, CSRF defense, CORS allowlist, rate limiting, Helmet, Zod validation, server-side RBAC, encryption, dependency scans and MFA for admins. Audit only necessary events, not surveillance of users' browsing or passwords. Provide deletion/export and clear retention. API keys encrypted server-side, no VITE_ secret, no logging keys. The local CLI is not a secure multi-tenant cloud scanner.

## Integration responsibilities
Grok planner: issue priorities and permitted tool plan. Grok executor: analyze observations, possible root cause, confidence, suggested patch and verification; deterministic host executes approved read-only tools in future. Current agents analyze reduced evidence after scan; not an autonomous loop. Google PageSpeed: public URL lab/field metrics subject to quotas; Search Console: verified property OAuth; GitHub App: contents/metadata read. Optional axe-core and Lighthouse run locally without API keys. Provider errors should surface without losing collected evidence. Cost caps, bounded retries, circuit breaker, cancellation.
