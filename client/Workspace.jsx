"use client";
import { useState, useRef, useEffect } from "react";
import {
  Activity,
  Globe,
  Waypoints,
  SquareTerminal,
  FolderCode,
  Sparkles,
  MonitorPlay,
  Download,
  ArrowLeft,
  ArrowRight,
  Upload,
  Trash2,
  Box,
  ChevronRight,
  Play,
  ArrowUpRight,
  Copy,
  Check,
  Send,
} from "lucide-react";
import { Brand } from "./Brand";
import { api } from "./api.mjs";
import { Browser, Video } from "./Browser";
import {
  insights,
  eventRow,
  requestRow,
  readReport,
  scrub,
  target,
} from "./inspect.mjs";
import { fromFolder, fromGitHub } from "./source.mjs";
const tabs = [
  ["Overview", Activity],
  ["Browser", Globe],
  ["Network", Waypoints],
  ["Console", SquareTerminal],
  ["Source code", FolderCode],
  ["Wing AI", Sparkles],
  ["YouTube", MonitorPlay],
];
const sampleNetwork = [
  ["GET", "/api/catalog", 200, 124],
  ["GET", "/api/cart", 200, 86],
  ["POST", "/api/checkout", 500, 1284],
  ["GET", "/assets/logo.svg", 200, 32],
].map(([method, path, status, ms]) => ({
  method,
  path,
  status,
  ms,
  source: "Sample",
}));
const example = {
  files: 2,
  available: 2,
  notes: [],
  routes: [
    { method: "GET", path: "/api/catalog", file: "catalog.ts", line: 12 },
    { method: "POST", path: "/api/checkout", file: "checkout.ts", line: 42 },
  ],
};
const empty = { files: 0, routes: [], notes: [] };
function Results({ findings, has }) {
  return (
    <div className="surface pad">
      <h3 className="row gap">
        <Sparkles size={18} className="orange" />
        Local findings
      </h3>
      {findings.length ? (
        findings.map((x, i) => (
          <article className="finding" key={i}>
            <strong>{x.title}</strong>
            <p>{x.detail}</p>
          </article>
        ))
      ) : (
        <p className="hint">
          {has
            ? "No rule matched this evidence. Unobserved behavior still needs testing."
            : "Run a request, import a HAR file or add console output to begin."}
        </p>
      )}
    </div>
  );
}
function Rows({ rows }) {
  return (
    <div className="tableWrap">
      <table>
        <thead>
          <tr>
            {["Method", "Request", "Status", "Time", "Source"].map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((x, i) => (
            <tr key={i}>
              <td>{x.method}</td>
              <td>{x.path}</td>
              <td className={!x.status || x.status >= 400 ? "orange" : ""}>
                {x.status || "Unreadable"}
              </td>
              <td>{x.ms == null ? "—" : x.ms + " ms"}</td>
              <td>{x.source}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="hint pad">No requests recorded yet.</p>}
    </div>
  );
}
function Connect() {
  const [tag, set] = useState(""),
    [copied, mark] = useState(false);
  useEffect(
    () =>
      set('<script src="' + location.origin + '/wingos-bridge.js"></script>'),
    [],
  );
  return (
    <details className="surface pad">
      <summary>Connect live console &amp; fetch events</summary>
      <p className="hint">
        For your own development page, place this tag before app scripts, then
        reload the Browser tab. It forwards warning and error text plus
        same-origin fetch metadata to this WingOS tab. Do not include sensitive
        logs. Remove it before shipping.
      </p>
      <div className="snippet">
        <code>{tag}</code>
        <button
          className="icon"
          aria-label="Copy bridge script"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(tag);
              mark(true);
            } catch {
              mark(false);
            }
          }}
        >
          {copied ? <Check /> : <Copy />}
        </button>
      </div>
    </details>
  );
}
async function textPreview(response, limit = 12288) {
  if (!response.body) return "";
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let text = "",
    bytes = 0;
  try {
    while (bytes < limit) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value.subarray(0, limit - bytes), {
        stream: true,
      });
      bytes += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return { text: text + decoder.decode(), limited: bytes >= limit };
}
export default function Workspace({
  project,
  onExit,
  demo = false,
  temporary = false,
  ai = false,
}) {
  const [page, showPage] = useState(null);
  const [tab, select] = useState("Overview"),
    [network, net] = useState(demo ? sampleNetwork : []),
    [events, log] = useState(
      demo
        ? [
            {
              kind: "error",
              message: "Checkout failed. TypeError at checkout.ts line 42.",
            },
          ]
        : [],
    );
  const [code, setCode] = useState(demo ? example : empty),
    [url, setUrl] = useState(project.url),
    [method, change] = useState("GET"),
    [reply, respond] = useState(""),
    [query, filter] = useState("");
  const [error, warn] = useState(""),
    [busy, wait] = useState(""),
    [linked, connect] = useState(false),
    [mounted, mount] = useState(false),
    [messages, chat] = useState([]),
    [prompt, ask] = useState(""),
    [consent, allow] = useState(false);
  const frame = useRef(null),
    har = useRef(null),
    folder = useRef(null);
  const { summary, findings } = insights(network, events, code);
  const has = network.length + events.length + code.files > 0;
  function go(t) {
    warn("");
    select(t);
    if (t === "Browser") mount(true);
  }
  useEffect(() => {
    if (demo) return;
    const origin = new URL(project.url).origin;
    function receive(e) {
      if (
        !frame.current ||
        e.source !== frame.current.contentWindow ||
        e.origin !== origin ||
        e.data?.wing !== "wingos-v1"
      )
        return;
      const d = e.data;
      if (d.kind === "ready") {
        connect(true);
        return;
      }
      if (
        d.kind === "request" &&
        typeof d.url === "string" &&
        typeof d.method === "string" &&
        Number.isFinite(d.ms) &&
        Number.isInteger(d.status)
      ) {
        net((n) => [...n, { ...requestRow(d), source: "Live" }].slice(-300));
      } else if (
        ["warn", "error", "rejection"].includes(d.kind) &&
        typeof d.message === "string"
      )
        log((l) => [...l, eventRow(d)].slice(-120));
    }
    addEventListener("message", receive);
    return () => removeEventListener("message", receive);
  }, [project, demo]);
  async function run(task, fn) {
    if (busy) return;
    warn("");
    wait(task);
    try {
      await fn();
    } catch (e) {
      warn(e.message || "Check your input and try again.");
    } finally {
      wait("");
    }
  }
  function inspectPage() {
    run("Reading page", async () => {
      showPage(null);
      const start = performance.now();
      let res;
      try {
        res = await fetch(project.url, {
          mode: "cors",
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
          cache: "no-store",
          signal: AbortSignal.timeout(12000),
        });
      } catch {
        net((n) =>
          [
            ...n,
            {
              ...requestRow({
                url: project.url,
                method: "GET",
                status: 0,
                ms: performance.now() - start,
              }),
              source: "URL",
            },
          ].slice(-300),
        );
        throw Error(
          "The browser could not read this URL. Check the server, redirects, CORS and local network access, or import a HAR instead.",
        );
      }
      const row = {
        ...requestRow({
          url: project.url,
          method: "GET",
          status: res.status,
          ms: performance.now() - start,
        }),
        source: "URL",
      };
      net((n) => [...n, row].slice(-300));
      const type = (res.headers.get("content-type") || "Unknown").split(";")[0];
      const details = { status: row.status, ms: row.ms, type };
      if (type.toLowerCase() === "text/html") {
        const { text, limited } = await textPreview(res, 262144);
        const { htmlInfo } = await import("./page-info.mjs");
        details.html = htmlInfo(text);
        details.limited = limited;
      } else if (res.body) await res.body.cancel();
      showPage(details);
    });
  }
  function request(e) {
    e.preventDefault();
    const body = new FormData(e.currentTarget).get("body");
    run("Sending", async () => {
      const address = target(new URL(url, project.url).href);
      if (new URL(address).origin !== new URL(project.url).origin)
        throw Error("Use the project’s origin, including its port.");
      const opts = {
        method,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        mode: "cors",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      };
      if (method === "POST") {
        try {
          opts.body = JSON.stringify(JSON.parse(body));
        } catch {
          throw Error("The request body must be valid JSON.");
        }
        if (!confirm("Send a POST to " + address + "? This can change data."))
          return;
        opts.headers = { "Content-Type": "application/json" };
      }
      respond("");
      const start = performance.now();
      let response;
      try {
        response = await fetch(address, opts);
      } catch {
        net((n) =>
          [
            ...n,
            {
              ...requestRow({
                url: address,
                status: 0,
                method,
                ms: performance.now() - start,
              }),
              source: "Manual",
            },
          ].slice(-300),
        );
        throw Error(
          "Response unavailable. Check CORS, browser permissions, redirects, timeout or the server. Import a HAR for more context.",
        );
      }
      net((n) =>
        [
          ...n,
          {
            ...requestRow({
              url: address,
              status: response.status,
              method,
              ms: performance.now() - start,
            }),
            source: "Manual",
          },
        ].slice(-300),
      );
      const type = response.headers.get("content-type") || "";
      const preview = /text\/|json|xml/i.test(type)
        ? await textPreview(response)
        : { text: "Non-text body hidden." };
      const text =
        preview.text + (preview.limited ? "\n… Preview limited to 12 KB" : "");
      respond("HTTP " + response.status + " · " + type + "\n\n" + text);
    });
  }
  function importReport(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    run("Importing", async () => {
      if (file.size > 10 * 1024 * 1024)
        throw Error("The file limit is 10 MB. Export a smaller capture.");
      const report = readReport(await file.text());
      net((n) =>
        [
          ...n,
          ...report.network.map((x) => ({ ...x, source: report.source })),
        ].slice(-300),
      );
      log((l) => [...l, ...report.events].slice(-120));
      go("Network");
    });
  }
  function exportReport() {
    if (
      !confirm(
        "This file contains observed paths and error text. Check for private details before sharing.",
      )
    )
      return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(
        [JSON.stringify({ network, events, summary, findings, page }, null, 2)],
        { type: "application/json" },
      ),
    );
    a.download = "wingos-report.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function explain(e) {
    e.preventDefault();
    const question = prompt.trim();
    if (!question) return;
    run("Asking Gemini", async () => {
      const { answer } = await api("explain", { question, summary });
      chat((history) => [...history, { question, answer }].slice(-8));
      ask("");
    });
  }
  const result = <Results has={has} findings={findings} />;
  const imp = (
    <button
      className="btn small secondary"
      disabled={!!busy}
      onClick={() => har.current.click()}
    >
      <Upload size={15} /> Import HAR / JSON
    </button>
  );
  const values = [
    ["Requests", network.length, "Network"],
    ["Failed or unreadable", summary.failed, "Network"],
    ["Console errors", summary.errors, "Console"],
    ["Possible routes", summary.routes, "Source code"],
  ];
  return (
    <main className="studio">
      <header className="workHeader">
        <Brand />
        <div className="crumb row gap">
          <ChevronRight size={15} />
          <Box size={15} />
          <strong>{project.name}</strong>
        </div>
        <div className="row gap push">
          {demo ? (
            <>
              <span className="sampleFlag">Sample data</span>
              <a className="btn small" href="/inspect">
                Inspect a URL <ArrowUpRight size={15} />
              </a>
            </>
          ) : (
            <button
              className="btn small secondary"
              onClick={() => {
                if (
                  !has ||
                  confirm(
                    "Leave this project? Unsaved captures and code results will be cleared.",
                  )
                )
                  onExit();
              }}
            >
              <ArrowLeft size={15} />
              {temporary ? "New URL" : "Projects"}
            </button>
          )}
        </div>
      </header>
      <aside className="rail">
        <div className="railTop label">Workspace</div>
        {tabs.map(([name, Icon]) => (
          <button
            key={name}
            aria-label={name}
            className={tab === name ? "active" : ""}
            aria-pressed={tab === name}
            onClick={() => go(name)}
          >
            <Icon size={17} />
            {name}
            {name === "Console" && summary.errors > 0 && (
              <span>{summary.errors}</span>
            )}
          </button>
        ))}
        <div className="railTail">
          <div className="row gap">
            <span className="tinyDot" />
            {demo
              ? "Demo mode"
              : linked
                ? "Bridge connected"
                : temporary
                  ? "Temporary session"
                  : "Browser session"}
          </div>
          <p>
            {demo
              ? "Explore a sample checkout failure."
              : "Captures clear when you leave."}
          </p>
        </div>
      </aside>
      <section className="desk">
        <div className="row spread workTitle">
          <div>
            <h1>{tab}</h1>
            <p className="mono">{project.url}</p>
          </div>
          <button
            className="btn secondary small"
            disabled={!has}
            onClick={exportReport}
          >
            <Download size={15} />
            Export report
          </button>
        </div>
        {!!error && (
          <div role="alert" className="alert">
            {error}
          </div>
        )}
        {busy && (
          <div role="status" className="hint">
            {busy}…
          </div>
        )}
        <input
          hidden
          type="file"
          accept=".har,.json"
          ref={har}
          onChange={importReport}
        />
        {tab === "Overview" && (
          <div className="flow">
            {!demo && (
              <div className="surface pad startRow">
                <div>
                  <h2>{has ? "Add more context" : "Inspect your app"}</h2>
                  <p>
                    Load a preview, send a request or import a DevTools capture.
                  </p>
                </div>
                <div className="row gap">
                  <button
                    className="btn small"
                    disabled={!!busy}
                    onClick={inspectPage}
                  >
                    Analyze URL <ArrowRight size={15} />
                  </button>
                  <button
                    className="btn small secondary"
                    onClick={() => go("Browser")}
                  >
                    <Globe size={15} />
                    Open browser
                  </button>
                  {imp}
                </div>
              </div>
            )}
            {page && (
              <div className="surface pad">
                <h3>Page response</h3>
                <p className="hint mono">
                  HTTP {page.status} · {page.ms} ms to headers · {page.type}
                </p>
                {page.html ? (
                  <>
                    <p className="metaLine">
                      {page.html.title || "No title found"}
                    </p>
                    <p>
                      Description{" "}
                      {page.html.description ? "present" : "not found"} ·{" "}
                      {page.html.h1} H1 headings · {page.html.images} images ·{" "}
                      {page.html.missingAlt} missing alt attributes
                    </p>
                    <p className="hint">
                      {page.limited
                        ? "Only the first 256 KB were parsed. "
                        : ""}
                      HTML before JavaScript runs. For a rendered page, open
                      Browser.
                    </p>
                  </>
                ) : (
                  <p>
                    Use Network to see the response body for a text or JSON
                    endpoint.
                  </p>
                )}
              </div>
            )}
            <div className="metrics">
              {values.map(([name, count, dest]) => (
                <button key={name} className="surface" onClick={() => go(dest)}>
                  <span>{name}</span>
                  <strong>{count}</strong>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>
            <div className="overviewGrid">
              <div className="surface">
                <div className="row spread pad">
                  <h3>Recent requests</h3>
                  <button className="textLink" onClick={() => go("Network")}>
                    View all <ArrowRight size={15} />
                  </button>
                </div>
                <Rows rows={network.slice(-8).reverse()} />
              </div>
              {result}
            </div>
            {!demo && <Connect />}
          </div>
        )}
        {(mounted || tab === "Browser") && (
          <div hidden={tab !== "Browser"}>
            <Browser
              frame={frame}
              linked={linked}
              project={project}
              demo={demo}
              reset={() => connect(false)}
            />
          </div>
        )}
        {tab === "Network" && (
          <div className="flow">
            {!demo && (
              <form onSubmit={request} className="surface pad flow">
                <h3>API request</h3>
                <div className="row gap requestBar">
                  <select
                    aria-label="Request method"
                    value={method}
                    onChange={(e) => change(e.target.value)}
                  >
                    {["GET", "HEAD", "POST"].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                  <input
                    aria-label="Request URL"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    required
                  />
                  <button className="btn small" disabled={!!busy}>
                    <Play size={13} />
                    Send
                  </button>
                </div>
                {method === "POST" && (
                  <textarea
                    name="body"
                    placeholder="JSON body"
                    aria-label="JSON body"
                    defaultValue="{}"
                    maxLength={16000}
                    required
                  />
                )}
                <p className="hint">
                  Browser request to this project only. No cookies or redirects.
                  Timing ends at response headers. Check CORS before sending
                  data.
                </p>
                {reply && <pre className="response">{reply}</pre>}
              </form>
            )}
            <div className="surface">
              <div className="row pad gap spread tableTools">
                <input
                  placeholder="Filter requests…"
                  aria-label="Filter requests"
                  value={query}
                  onChange={(e) => filter(e.target.value)}
                />
                {!demo && (
                  <>
                    {imp}
                    <button
                      className="icon"
                      aria-label="Clear requests"
                      onClick={() => {
                        net([]);
                        respond("");
                      }}
                    >
                      <Trash2 />
                    </button>
                  </>
                )}
              </div>
              <Rows
                rows={network
                  .filter((x) =>
                    (x.method + " " + x.path + " " + x.status)
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .reverse()}
              />
              <p className="hint pad">
                Up to 300 rows. Import HAR or WingOS JSON up to 10 MB. Imports
                omit headers, bodies and URL queries.
              </p>
            </div>
          </div>
        )}
        {tab === "Console" && (
          <div className="flow">
            {!demo && <Connect />}
            <div className="surface pad">
              <div className="row spread">
                <h3>Console events</h3>
                {!demo && (
                  <button
                    className="icon"
                    aria-label="Clear console"
                    onClick={() => log([])}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
              {events.map((x, i) => (
                <div className="event mono" key={i}>
                  <span className="orange">{x.kind}</span>
                  {x.message}
                </div>
              ))}
              {!events.length && (
                <p className="hint">
                  No events yet. Connect the bridge or paste sanitized output
                  below.
                </p>
              )}
            </div>
            {!demo && (
              <form
                className="surface pad flow"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const lines = new FormData(form)
                    .get("logs")
                    .split("\n")
                    .filter((s) => s.trim())
                    .map((message) =>
                      eventRow({
                        message,
                        kind: /error|failed|exception/i.test(message)
                          ? "error"
                          : "log",
                      }),
                    );
                  log((l) => [...l, ...lines].slice(-120));
                  form.reset();
                }}
              >
                <textarea
                  aria-label="Console output"
                  rows={5}
                  placeholder="Paste console output without private data…"
                  required
                  name="logs"
                  maxLength={24000}
                />
                <button className="btn small">Add console lines</button>
              </form>
            )}
          </div>
        )}
        {tab === "Source code" && (
          <div className="flow">
            {!demo && (
              <section className="surface pad flow">
                <h2>Add your source</h2>
                <p>
                  WingOS reads JavaScript and TypeScript in this tab. It never
                  executes files. Choose your own folder or a public repository
                  you maintain.
                </p>
                <input
                  hidden
                  type="file"
                  multiple
                  webkitdirectory=""
                  ref={folder}
                  onChange={(e) => {
                    const files = [...e.target.files];
                    e.target.value = "";
                    if (files.length)
                      run("Reading code", async () =>
                        setCode(await fromFolder(files)),
                      );
                  }}
                />
                <button
                  className="btn small secondary"
                  disabled={!!busy}
                  onClick={() => folder.current.click()}
                >
                  <FolderCode size={15} />
                  Choose folder
                </button>
                <form
                  className="row gap stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const repo = new FormData(e.currentTarget).get("repo");
                    run("Reading GitHub", async () =>
                      setCode(await fromGitHub(repo)),
                    );
                  }}
                >
                  <input
                    name="repo"
                    placeholder="owner/repository"
                    aria-label="Public repository"
                    required
                  />
                  <button className="btn small secondary" disabled={!!busy}>
                    Read public repo <ArrowRight size={14} />
                  </button>
                </form>
                <p className="hint">
                  Up to 300 local files or 16 public files, 250 KB each and 6 MB
                  total. Public mode contacts GitHub and uses its anonymous
                  quota.
                </p>
              </section>
            )}
            <section className="surface">
              <div className="pad">
                <h3>Possible handlers</h3>
                <p className="hint">
                  {code.files} of {code.available || 0} eligible files read.{" "}
                  {code.truncated ? "GitHub returned a partial tree. " : ""}
                  Literal Express and Next.js route patterns only. Confirm mount
                  prefixes and dynamic paths.
                </p>
              </div>
              <div className="tableWrap">
                <table>
                  <thead>
                    <tr>
                      <th>Method</th>
                      <th>Path</th>
                      <th>File</th>
                      <th>Line</th>
                    </tr>
                  </thead>
                  <tbody>
                    {code.routes.map((x, i) => (
                      <tr key={i}>
                        <td className="orange">{x.method}</td>
                        <td>{x.path}</td>
                        <td>{x.file}</td>
                        <td>{x.line}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            {result}
          </div>
        )}
        {tab === "Wing AI" && (
          <div className="flow">
            {result}
            <section className="surface pad flow">
              <h2>Ask Gemini</h2>
              {messages.map(({ question, answer }, i) => (
                <article className="finding" key={i}>
                  <strong>{question}</strong>
                  <p className="answer">{answer}</p>
                </article>
              ))}
              {!ai ? (
                <p>
                  {demo
                    ? "Gemini is off for the sample. The results above are local checks."
                    : temporary
                      ? "Temporary inspections use local checks. Cloud AI requires a configured account."
                      : "Gemini needs GEMINI_API_KEY and GEMINI_MODEL on the server. Local checks work without them."}
                </p>
              ) : (
                <form className="flow" onSubmit={explain}>
                  <textarea
                    value={prompt}
                    rows={3}
                    maxLength={500}
                    onChange={(e) => ask(e.target.value)}
                    placeholder="Why might this request be failing?"
                    aria-label="Question for Gemini"
                    required
                  />
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => allow(e.target.checked)}
                    />
                    Share my question, counts and error status codes with
                    Gemini. Keep secrets out of the question. API charges may
                    apply.
                  </label>
                  <button
                    className="btn small"
                    disabled={!consent || !!busy || !prompt.trim()}
                  >
                    <Send size={15} />
                    Ask Gemini
                  </button>
                </form>
              )}
            </section>
          </div>
        )}
        {tab === "YouTube" && <Video demo={demo} />}
      </section>
    </main>
  );
}
