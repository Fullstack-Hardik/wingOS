// Curated defensive engineering reference registry for WingOS Security Analysis.
// Retrieval-based contextual index: only category-relevant references are attached to UI details or AI requests.

export const SECURITY_DOCS_VERIFIED_AT = "2026-12-30";

export const SECURITY_DOC_REGISTRY = [
  {
    id: "owasp-cheatsheets",
    title: "OWASP Cheat Sheet Series",
    url: "https://cheatsheetseries.owasp.org/",
    topic: "Defensive web application controls",
    categories: ["code-review", "configuration", "api-security"],
    summary: "Actionable defensive checklists for web apps, APIs, headers, and hardening.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "owasp-asvs",
    title: "OWASP ASVS",
    url: "https://owasp.org/www-project-application-security-verification-standard/",
    topic: "Security verification requirements",
    categories: ["code-review", "test-coverage", "authorization", "authentication"],
    summary: "Baseline technical verification controls for testing and coverage tracking.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "owasp-top-10",
    title: "OWASP Top 10",
    url: "https://owasp.org/www-project-top-ten/",
    topic: "Critical web application risks",
    categories: ["code-review", "dependencies", "authorization", "configuration"],
    summary: "Awareness taxonomy covering broken access control, misconfiguration, and vulnerable components.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "express-security",
    title: "Express Production Security Best Practices",
    url: "https://expressjs.com/en/security/",
    topic: "Express hardening and headers",
    categories: ["api-security", "configuration", "code-review"],
    summary: "Guidance for Helmet, cookies, disabling X-Powered-By, TLS termination, and error handling.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "nodejs-docs",
    title: "Node.js Documentation",
    url: "https://nodejs.org/docs/latest/api/",
    topic: "Runtime APIs, TLS, and crypto",
    categories: ["encryption", "code-review", "dependencies"],
    summary: "Official Node.js docs for tls, crypto, http, and runtime security model.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "helmet-docs",
    title: "Helmet Security Headers",
    url: "https://helmetjs.github.io/",
    topic: "Express HTTP security headers",
    categories: ["api-security"],
    summary: "Sets CSP, HSTS, X-Content-Type-Options, Referrer-Policy, and frame protections on Express apps.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "zod-docs",
    title: "Zod Schema Validation",
    url: "https://zod.dev/",
    topic: "Runtime TypeScript/JS schema validation",
    categories: ["input-validation"],
    summary: "Runtime parsing and strict validation for request bodies, params, query strings, and env vars.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "mongodb-security",
    title: "MongoDB Security Checklist",
    url: "https://www.mongodb.com/docs/manual/security/",
    topic: "Database access control and hardening",
    categories: ["database"],
    summary: "Least-privilege RBAC, TLS connections, network isolation, encryption at rest, and auditing.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "mdn-http",
    title: "MDN Web Docs — HTTP",
    url: "https://developer.mozilla.org/en-US/docs/Web/HTTP",
    topic: "HTTP headers, CORS, CSP, and cookies",
    categories: ["api-security", "encryption", "configuration"],
    summary: "Reference for response security headers, CORS semantics, HSTS, and cookie attributes.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "github-docs",
    title: "GitHub Security Documentation",
    url: "https://docs.github.com/",
    topic: "Secret scanning, Dependabot, and CI",
    categories: ["dependencies", "credentials", "test-coverage", "configuration"],
    summary: "Guidance for dependency audits, secret scanning, branch protection, and CI workflows.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "nextjs-docs",
    title: "Next.js Documentation",
    url: "https://nextjs.org/docs",
    topic: "Next.js headers, env separation, and server actions",
    categories: ["configuration", "api-security", "code-review", "dependencies"],
    summary: "Built-in headers/redirects in next.config, NEXT_PUBLIC_ boundaries, and server-side safety.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "owasp-auth",
    title: "OWASP Authentication Cheat Sheet",
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html",
    topic: "Password hashing, MFA, and login safety",
    categories: ["authentication"],
    summary: "Covers password storage, rate limiting, account lockout, MFA, and safe error responses.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "owasp-authz",
    title: "OWASP Authorization Cheat Sheet",
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html",
    topic: "Least privilege and server-side checks",
    categories: ["authorization"],
    summary: "Enforce deny-by-default permissions and object ownership verification on every protected route.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "owasp-validation",
    title: "OWASP Input Validation Cheat Sheet",
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html",
    topic: "Allow-list validation and file uploads",
    categories: ["input-validation"],
    summary: "Server-side schema checks, strict types, length limits, and safe upload restrictions.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "owasp-secrets",
    title: "OWASP Secrets Management Cheat Sheet",
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html",
    topic: "Credential storage, separation, and rotation",
    categories: ["credentials"],
    summary: "Keep secrets out of git and client bundles; rotate credentials and redact logs.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "owasp-logging",
    title: "OWASP Logging Cheat Sheet",
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html",
    topic: "Security event logging and redaction",
    categories: ["monitoring"],
    summary: "Log structured auth and error events without passwords, tokens, session IDs, or PII.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
  {
    id: "owasp-session",
    title: "OWASP Session Management Cheat Sheet",
    url: "https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html",
    topic: "Session lifetime, cookies, and logout",
    categories: ["authentication", "encryption"],
    summary: "Use HttpOnly, Secure, SameSite cookies, short idle timeouts, and full logout invalidation.",
    lastVerified: SECURITY_DOCS_VERIFIED_AT,
  },
];

export function getDocsForCategory(categoryId, limit = 4) {
  return SECURITY_DOC_REGISTRY
    .filter((doc) => doc.categories.includes(categoryId))
    .slice(0, limit)
    .map(({ id, title, url, topic, lastVerified }) => ({ id, title, url, topic, lastVerified }));
}

export function getCompactDocIndex(categoryIds = []) {
  const wanted = new Set(categoryIds);
  const selected = wanted.size
    ? SECURITY_DOC_REGISTRY.filter((d) => d.categories.some((c) => wanted.has(c)))
    : SECURITY_DOC_REGISTRY;
  return selected.slice(0, 6).map((d) => ({ title: d.title, url: d.url, topic: d.topic }));
}
