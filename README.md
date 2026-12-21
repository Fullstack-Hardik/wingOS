# Winx OS

A local-first developer diagnostics workspace: browser inspection + source context + AI-assisted explanations. **Version 0.1 — starter, not a production service.**

## Coming soon landing page

Node 22+ only; no dependencies needed for landing.

```sh
npm run dev
```

Open http://127.0.0.1:4173. Or open `public/index.html` directly. The original orange WebGL shader has a CSS fallback and respects reduced motion. Replace `public/logo.svg` with the final artwork. Vercel config publishes only `public` (no scanner or API secrets). No deployment is included.

## Local browser inspection

```sh
npm install
npx playwright install chromium
npm run scan -- --url http://localhost:3000 --authorized --folder ./my-project
npm run scan -- --url https://your-authorized-domain.example --authorized --repo owner/repository
node src/cli.mjs --url http://localhost:3000 --authorized > report.json
```

Run on your own machine, with permission. The scanner uses a fresh browser, not your logged-in browser. It restricts requests to the explicitly chosen origin and read-oriented HTTP methods, so apps using third-party resources may look broken. It captures HTTP errors, console errors, navigation, basic DOM/SEO and selected header presence. Folder/repo functions currently inventory filenames only, not semantic source-code analysis. No automatic localhost discovery, code execution, modification, or cloud scanning yet. Report JSON may contain sensitive error text; review before sharing.

## React studio prototype

```sh
npm --prefix apps/studio install
npm run studio
```

The studio builds a local CLI command and imports real report JSON; it does not run scans directly. Admin is a clearly marked blueprint.

## Grok AI

Copy `.env.example` to `.env` and set `XAI_API_KEY`, `XAI_PLANNER_MODEL`, `XAI_EXECUTOR_MODEL` to available models in your xAI account. Use `--ai` to opt in to two sequential paid API calls. Only reduced structured evidence is sent: no raw console messages, URLs or source code. This protects privacy but limits diagnosis precision. No AI calls without opt-in. API keys live in environment variables, not JSON. `config/providers.json` and `config/features.json` are declarative planning settings, not live control-plane controls yet. GitHub token is optional for public repo metadata; private repo access requires appropriately scoped token. PageSpeed and Search Console are planned integrations only.

## Documents

- `docs/ARCHITECTURE.md` — system design, API contracts, data model, safety, deployment
- `docs/ROADMAP.md` — phases, acceptance criteria and design references
- `docs/PRIVACY-DRAFT.md` — proposed policy, requires review before publication

## Run from GitHub

```sh
git clone https://github.com/Fullstack-Hardik/windOS.git
cd windOS
npm test
npm run dev
```

Do not commit `.env` or reports. For Vercel import, select Other framework, no build command, output directory `public`. Only the static landing page is deployable this way; the inspection API runs locally.

## v0.2 local MVP
Start `npm run dev`, then open **http://127.0.0.1:4173/studio**. The local inspector supports HTTP-only mode without dependencies, optional Playwright browser mode, a GitHub metadata inventory, opt-in Grok review, and JSON reports. The local CLI supports selected local source folders and candidate Express routes and package dependencies. Example:

```sh
npm run scan -- --url http://127.0.0.1:4173 --authorized --http-only --folder ./ > /tmp/winx-report.json
```

Use the local server only (never expose it to a public host). The studio cannot access arbitrary local folder paths; use CLI and import JSON. Dynamic routes, deep AST analysis, admin auth, cloud jobs and provider integrations remain planned. The Google CSE ID, RapidAPI, news RAG, YouTube, Gemini, Groq, Postman, CrUX, Web Risk, Vercel, Sentry, Cloudflare, OSV and deps.dev are configuration placeholders. Do not use any credential previously shared in chat; rotate/restrict credentials before setting private environment variables.
