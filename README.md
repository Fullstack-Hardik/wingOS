# WingOS 0.4

A web workspace for debugging an app you own or are authorized to inspect. Start with a URL, check a request, then add console output, a HAR file or source code. The public demo uses a checkout failure with sample data.

## Start on localhost

Use Node 24 LTS and npm. Run these commands in the repository root.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000), then **Start a project → Sign up → New project**. Try [the demo](http://localhost:3000/demo) without an account. Use another port for the app under test. Keep the hostname consistent with BETTER_AUTH_URL. By default, local email and password accounts use SQLite and a random secret under the ignored .wingos directory. Local registration does not verify email ownership. Keep local mode bound to loopback.

## Temporary inspections

Open [/inspect](https://windos-lovat.vercel.app/inspect) for a one-tab session without an account. The page accepts a project origin only through a user-submitted form. Opening it does not trigger a request to the target. Select Analyze URL or Open browser yourself. Temporary sessions have no access to saved projects or cloud AI. Export the report before closing the tab. The signed-in project API still checks the session and owner.

## First inspection

1. Create a project using an HTTPS address or a localhost HTTP address, without login details, a query or a fragment. The account stores its name and URL.
2. **Analyze URL** makes one browser GET without cookies or redirects. For readable HTML it summarizes the title, description, H1 count and missing alt attributes from the first 256 KB, before JavaScript runs. The browser can block access.
3. **Browser** previews pages within a sandboxed iframe. Enter paths on the project origin. Back and forward follow the WingOS address history. Use the external link if embedding is disabled.
4. **Network** sends a manual GET, HEAD or confirmed JSON POST to that origin. POST may change data. Response previews are limited to 12 KB. Import a sanitized Chrome HAR or a WingOS JSON file up to 10 MB when CORS or local network permissions prevent reading responses.
5. **Console** accepts copied output. To capture warnings, errors and same-origin fetch metadata in a development build, copy the script tag from Console, place it before application scripts in your own app, then reload the preview. Review the script before use. Remove it before shipping. This cannot read arbitrary DevTools sessions.
6. **Source code** reads up to 300 local JS/TS files or up to 16 files from a public GitHub repository, 250 KB per file and 6 MB total. Importing is read-only. Heuristics match HTTP methods and paths to literal Express routes and Next.js App Router handlers. Dynamic routes, mounts, comments and paths from unrelated hosts can cause misses or false matches. Confirm the suggested line.
7. **Wing AI** shows local rule-based findings. Only an explicit Gemini request sends the current question, aggregate counts and error status codes to Google. Use no sensitive information. No background AI billing. **YouTube** loads a player by video ID and links to Studio for downloading your own uploads.
8. **Export report** saves a local JSON copy. Logs, paths and filenames can contain private information even after filtering. Review before sharing. Switching projects or reloading clears the in-memory evidence. Network and console retain at most 300 and 120 entries respectively.

## Hosted setup

Use the **repository root**, Next.js preset, Node 24 and the project's vercel.json. Clear old dashboard overrides for a static public directory. The home page and /demo work without hosted secrets. Authentication is disabled until the hosted database and canonical origin are configured. Avoid putting a production database or secret in a public preview.

Use server environment variables. See .env.example for names. Never commit credentials or put provider secrets in NEXT_PUBLIC variables.

| Setting | Purpose |
| --- | --- |
| BETTER_AUTH_URL | Exact HTTPS origin with no trailing slash |
| BETTER_AUTH_SECRET | Unique random secret with at least 32 characters |
| DATABASE_URL | Dedicated Postgres database with TLS and a connection pool sized for the deployment |
| GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET | Google web OAuth client |
| GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET | GitHub OAuth App, separate from public repository reads |
| RESEND_API_KEY and MAIL_FROM | Verified sending identity for hosted email signup and login |
| GEMINI_API_KEY and GEMINI_MODEL | Optional Google AI Studio API key and available generateContent model ID, without models/ |

Generate a secret in a trusted terminal with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`. Store the result in the hosting secret manager. Run `npm run db:init` once against the target database from a trusted environment with the same database, origin, secret and provider settings. The command reads .env.local when present. Review migrations and back up existing databases before upgrades. Prefer separate test and production credentials.

Set the authorized callback at each provider by appending the matching path to BETTER_AUTH_URL.

- [Google web client](https://better-auth.com/docs/authentication/google) uses `/api/auth/callback/google`.
- [GitHub OAuth App](https://better-auth.com/docs/authentication/github) uses `/api/auth/callback/github`.

Use a separate OAuth app for localhost if necessary. No automatic account linking between providers. Configure at least one sign-in method. After a deployment, verify provider consent, callback, mail delivery and logout with test accounts. Password recovery, account removal and an independent security review remain launch work.

## Data boundaries

The Next.js API stores accounts, sessions, OAuth metadata, projects and rate counters. It never proxies a user-supplied project address. Credentials are handled by Better Auth. Origin checks, restricted auth paths, scoped queries and database-backed request limits protect the API. Vercel uses its managed client address header. Direct local deployments share a loopback limit. When using another trusted proxy, implement and verify its address handling before opening access. Browser controls still apply to local network access, CORS and framing. The optional bridge forwards development text to its own script origin in a parent window. Keep private data out of the app being debugged.

## Verification

```sh
npm test
node tests/html.mjs
npm run build
npm start
```

For the optional integration test, start a disposable localhost instance with dummy values for both OAuth client IDs and secrets and Gemini disabled. Run `node tests/integration.mjs` separately. This creates temporary users and exercises rate limits. No provider login happens. Do not run it against real user data.

The application uses app/ for Next.js pages and API routes, client/ for UI and inspection modules, and server/ for authentication and persistence. See [third-party notices](THIRD-PARTY.md) for the React Bits background and 21st.dev spotlight. The previous local prototype remains available via `npm run legacy` and `npm run scan -- --help`. Files under docs/, config/, src/ and apps/studio/ describe or support that earlier prototype. They do not enable cloud inspection in the web app.
