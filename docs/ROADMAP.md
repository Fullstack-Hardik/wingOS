# Roadmap and design system

## Status and acceptance gates
| Phase | Deliverable | Acceptance gate |
|---|---|---|
| 0 | Static landing, original shader, logo placeholder | Responsive, reduced-motion support, no external requests |
| 1 | Local CLI + React report prototype (starter included) | Playwright real smoke tests, local URL, errors visible, source inventory, no secret values |
| 2 | Deep source correlation + local agent | User-confirmed port selection, file limits, AST/source map matching, source consent, reproducible findings |
| 3 | Auth / cloud scanner / GitHub App | Tenant isolation, isolated egress, job cancellation, permission checks, source quotas |
| 4 | Grok orchestration / PageSpeed / Search Console | Structured outputs, tool allowlist, consent, budgets, provider failure handling, evidence-linked suggestions |
| 5 | Admin and privacy | RBAC/MFA, feature flags, maintenance, append-only audit, versioned policy, retention/deletion, no secret surveillance |
| 6 | Production beta | Threat model review, integration tests, performance and accessibility tests, monitoring, backup/restore |

## UI template
Black #080808, glass #ffffff08, border #ffffff20, primary #ff7a36, text #f7f4f0. System typography, 12–20px radii, 18px blur, restrained glow. Landing: wordmark, coming soon, animated orange shader. Studio: left sidebar, URL/source command bar, results tabs (Network, Console, DOM, SEO, Performance, Accessibility, Security), AI planner/executor timeline, findings evidence and suggested fixes, reports. Admin: user/session overview, first-party audit events, policy revision editor, flags, maintenance confirmation, system logs filtered/redacted. Mobile: stacked panels, keyboard navigation, accessible contrast, reduced motion.

## Design sources (reference only)
- https://reactbits.dev/ — animated component and background inspiration; review individual license before copying.
- https://21st.dev/ — community components; check each author/license and dependency before use.
- https://docs.21st.dev/@a-rok/components/1-shader — orange shader reference.
The included WebGL shader and CSS are original implementation, not copied component code. No registry installation or live design connector yet. Keep attribution and license file for every imported component.

## Suggested differentiators
Evidence-to-source mapping, before/after comparison, baseline regression, shareable redacted report, local-first offline diagnostics, reproducible scan profiles, API cost display, severity/confidence separation, false-positive feedback. Avoid claiming full security testing or guaranteed root cause.
