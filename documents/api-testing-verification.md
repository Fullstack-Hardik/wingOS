# WingOS API Testing verification · 27 December 2026

## Working with a project

Open API Testing from the selected project. The APIs list merges discovered routes with requests observed for this project, saved requests and recent history. Click a row to populate the editor. Review the URL and method before pressing Send. A discovered path is a candidate, not evidence of a successful request.

| Tab | Use it to |
| --- | --- |
| Params | Fill a required path such as /users/:id or add a filter such as page=2 |
| Authorization | Add a Bearer token, Basic credentials or an API key for a protected route |
| Headers | Ask for a specific format with Accept or set Content-Type for a payload |
| Body | Submit JSON, form data or text on methods that accept a body |
| Tests | Define expected status, timing, text or JSON fields. No new request has implicit tests |
| Scripts | Write checks such as `status 201` and `exists id`. Arbitrary JavaScript is disabled |
| Variables | Define BASE_URL and reuse it as `{{BASE_URL}}/users` |
| Settings | Adjust local timeout or hosted redirect behavior |

Overview uses the returned status, content type, parsed data and measurements. HTTP success alone cannot verify application correctness. Inspect Body for source, Preview for a snapshot, or Visualize for rows, numeric fields and latency. Captures are bounded to 64 KiB. Timing describes the observed request, including transport overhead.

## Local development

The hosted service cannot contact your machine's loopback address. Browser mode sends the request directly without cookies. A local server can return HTTP 200 while the browser withholds the body. Check DevTools for CORS, browser permissions and redirects. A generic fetch failure alone does not prove which one occurred.

For Express with the cors package, apply the middleware to the existing development route before its handler. Use the exact trusted origin. Keep normal authorization in place.

```js
import cors from "cors"
const allowWing = cors({ origin: "https://wingoslive.vercel.app" })
app.options("/", allowWing)
app.get("/", allowWing, homeHandler)
```

The server that serves the requested URL must set the header. Configuring a separate API will not affect a frontend served at port 3000. For other paths configure their own preflight and responses. Browser requests stop at redirects. Enter the final URL. WingOS never retries a failed mutation over another transport.

Preview starts with a sandboxed snapshot. Load website requests a separate GET and can execute page scripts in an isolated frame. It does not replay custom API headers. Local preview after a blocked fetch omits query values. Sites can refuse framing or require origin storage. Open live in a separate tab in those cases.

## Sync and privacy

- Auto checks the attached repository on opening, on returning to a visible tab and every two minutes while visible. A changed Git tree triggers a new route scan. Manual Sync forces a scan. Folder imports must be selected again.
- The syntax index recognizes literal routes, common Express imports, nested mounts and chained methods. Dynamic paths, unsupported frameworks and files outside scan limits can be missed. GitHub reads up to 96 eligible files with a token or 24 without. Local folders have a 300-file and 6 MB budget. Coverage appears beside endpoints.
- Request history retains up to 25 entries per account, project and attached target in this browser. Saved collections have a limit of 40 entries. History excludes query strings, bodies and request headers. Keep secrets out of paths, saved data and prompts. Clear History does not delete independent network evidence.
- Dashboard, Projects and Profile read the local activity. The API assistant receives the edited prompt and compact measurements. The API review skips the planning call, caps output at 550 tokens and uses the existing five-minute server cache. No provider response is claimed by the fixture test.

## Verification

The production client build passed. All 53 automated tests passed with Chromium enabled. The separate Playwright smoke test passed at 1400 × 840 and 390 × 844. It covers a changed repository revision, HTML snapshot, script-rendered page, actual blocked and allowed browser fetches, table, line graph, editable AI prompt and table, dashboard reload, project isolation and mobile rail placement. Session, GitHub and AI responses are fixtures. Live user credentials and the user's localhost were outside the test environment.

Run `npm run build` and `npm test` from the repository root. For browser verification, start the built Next client on 127.0.0.1 port 3000 with API_URL set to http://127.0.0.1:4000. Leave port 4000 free for the fixture and run `node server/tests/api-browser.smoke.mjs`. Set CHROME_PATH if Chromium is installed separately.
