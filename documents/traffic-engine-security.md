# WingOS Virtual Browser Traffic Engine — Security & Abuse Prevention

## Mandatory Controls
1. **Target Ownership Verification**:
   - Remote origins require proof via either HTTP well-known token (`https://<origin>/.well-known/wingos-verify.txt`) or DNS TXT record (`_wingos-verify.<host>`).
   - Unverified origins are rejected with HTTP `403` on both test creation and test start.
2. **SSRF & DNS Rebinding Protection**:
   - Every outbound navigation, redirect, and subrequest is checked via `server/net-guard.mjs` and `shouldAllowTrafficSubrequest`.
   - Private RFC1918, loopback, link-local, CGNAT, and cloud metadata IPs (`169.254.169.254`, `metadata.google.internal`, `*.internal`) are blocked on hosted workers.
   - Localhost testing is strictly allowed only inside local runner mode (`local === true`).
3. **Origin & Third-Party Restrictions**:
   - Subrequests to third-party origins are blocked unless explicitly enabled by the test owner.
4. **No Arbitrary Scripts / No Destructive Actions**:
   - Users cannot submit arbitrary executable JavaScript for either Playwright or k6.
   - User journey validation blocks destructive/transactional verbs (`delete`, `purchase`, `checkout`, `pay`, `transfer`, `unsubscribe`, `logout`) and sensitive credential inputs (`password`, `cvv`, `card`, `token`, `secret`).
5. **No Stealth / No Bot-Bypass / No Fake Engagement**:
   - WingOS never implements stealth plugins, proxy rotation, CAPTCHA bypassing, bot-detection evasion, or artificial advertising impressions/visitor claims.
6. **Resource Budgets & Emergency Stop**:
   - Conservative hard limits enforced server-side (`TRAFFIC_MAX_CONCURRENCY`, `TRAFFIC_MAX_SESSIONS`, `TRAFFIC_MAX_DURATION_SEC`, `TRAFFIC_MAX_PROTOCOL_VUS`).
   - Tests auto-stop if session failure rate exceeds the configured safety threshold after 3 sessions.
   - Emergency Stop (`POST /api/traffic/tests/:id/stop`) triggers `AbortController` and closes Chromium instances cleanly.
7. **Secret Redaction & Audit Logging**:
   - Authorization, Cookie, Set-Cookie, API key, and token headers/query params are redacted before storage or UI display.
   - All target verifications, test starts, completions, failures, and cancellations are logged to `wing_audit_logs`.
