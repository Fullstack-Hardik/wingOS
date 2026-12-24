"use client";
import { useState, useRef, useEffect, useCallback } from "react";
import {
  Activity,
  Waypoints,
  SquareTerminal,
  FolderCode,
  Sparkles,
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
  Compass,
  ShieldCheck,
  Save,
  FileJson,
  Loader2,
  Newspaper,
  ExternalLink,
} from "lucide-react";
import { Brand } from "./Brand";
import { api } from "../lib/api.mjs";
import {
  insights,
  eventRow,
  requestRow,
  readReport,
  apiTarget,
} from "../lib/inspect.mjs";
import {Agents, Evidence, checksFor} from "./Diagnostics";
import { fromFolder } from "../lib/source.mjs";

const tabs = [
  ["Overview", Activity],
  ["API & Postman", Send],
  ["Network", Waypoints],
  ["Console", SquareTerminal],
  ["SEO & Security", ShieldCheck],
  ["Source Code", FolderCode],
  ["Wing AI & News", Sparkles],
  ["Reports", FileJson],
];

const emptyCode = { files: 0, available: 0, routes: [], notes: [] };

function Results({ findings, has }) {
  return (
    <div className="surface pad">
      <h3 className="row gap">
        <Sparkles size={18} className="orange" />
        Diagnostic findings
      </h3>
      {findings.length ? (
        findings.map((x, i) => (
          <article className="finding" key={i}>
            <div className="row spread gap">
              <strong>{x.title}</strong>
              {x.severity && <span className={"sevTag " + x.severity}>{x.severity}</span>}
            </div>
            <p>{x.detail}</p>
          </article>
        ))
      ) : (
        <p className="hint">
          {has
            ? "No deterministic rule flagged an issue in the current evidence."
            : "Analyze the URL, run an API request, import a HAR file, or add source code to begin."}
        </p>
      )}
    </div>
  );
}

function RequestTable({ rows }) {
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
              <td className="orange">{x.method}</td>
              <td>{x.timings || x.protocol || x.bytes!=null ? <details>
                <summary>{x.path}</summary>
                <div className="flow pad">
                  <strong>{x.protocol} {x.bytes!=null && x.bytes+" bytes"}</strong>
                  {Object.entries(x.timings||{}).map(([phase,time])=><div key={phase}>{phase} · {time} ms</div>)}
                </div>
              </details> : x.path}</td>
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

function ConnectBridge({ url, setEvents, setNetwork }) {
  const frame = useRef(null);
  const [running, setRunning] = useState(false);
  const [connected, setConnected] = useState(false);
  const [performanceData, setPerformanceData] = useState([]);
  const [properties, setProperties] = useState(null);
  const local = url && ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  useEffect(() => {
    if (!running) return;
    const origin = new URL(url).origin;
    let remaining = 350;
    function receive(e) {
      if (!frame.current || e.source !== frame.current.contentWindow || e.origin !== origin ||
          e.data?.wing !== "wingos-v1" || remaining-- <= 0) return;
      const data = e.data;
      if (data.kind === "ready") {
        setConnected(true);
        setProperties([data.width, data.height, data.dpr].map(n => Number(n) || 0));
      } else if (data.kind === "performance") {
        setPerformanceData(["dns","connect","firstByte","domReady","load","paint","resources"].filter(k=>Number.isFinite(data[k])&&data[k]>=0).map(k=>[k,Math.round(data[k])]));
      } else if (data.kind === "request" && typeof data.url === "string" &&
          data.url.startsWith(origin + "/") && typeof data.method === "string") {
        const row = requestRow(data);
        setNetwork(rows => [...rows, { ...row, source: "Dev bridge" }].slice(-500));
      } else if (["warn", "error", "rejection"].includes(data.kind) && typeof data.message === "string") {
        setEvents(rows => [...rows, eventRow(data)].slice(-200));
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [url, running, setEvents, setNetwork]);

  const [tag, setTag] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setTag(`<script src="${location.origin}/wingos-bridge.js"></script>`);
  }, []);
  return (
    <details className="surface pad">
      <summary>Connect live console &amp; fetch events (dev builds)</summary>
      <p className="hint">
        Add this script tag before your app scripts in local development to capture warnings,
        errors, rejections, and same-origin fetch metadata. Remove before shipping to production.
      </p>
      <div className="snippet">
        <code>{tag}</code>
        <button
          className="icon"
          aria-label="Copy bridge script"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(tag);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            } catch {}
          }}
        >
          {copied ? <Check /> : <Copy />}
        </button>
      </div>
      {local && tag && new URL(url).origin !== location.origin ? <>
        <button className="btn small" onClick={() => { setRunning(!running); setConnected(false); }}>
          {running ? "Stop capture" : "Open local preview"}
        </button>
        {running && <>
          <p role="status">{connected ? `Connected · ${properties[0]} × ${properties[1]} · DPR ${properties[2]}` :
            "Waiting for bridge. The local app must allow embedding."}</p>
          {connected && performanceData.length>0 && <div className="kvGrid mono">{performanceData.map(([k,v])=><div key={k}><span>{k}</span><strong>{v}{k!=="resources"&&" ms"}</strong></div>)}</div>}
          <iframe title="Local development preview" sandbox="allow-scripts allow-same-origin"
            referrerPolicy="no-referrer" width="100%" height="300" ref={frame} src={url} />
        </>}
      </> : <p>Use a separate localhost app for live preview. Hosted apps can import HAR files and logs.</p>}
    </details>
  );
}

async function textPreview(response, limit = 32768) {
  if (!response.body) return { text: "", limited: false };
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (bytes < limit) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value.subarray(0, limit - bytes), { stream: true });
      bytes += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return { text: text + decoder.decode(), limited: bytes >= limit };
}

export default function Workspace({ project, onExit, providers = {} }) {
  const [tab, setTab] = useState(project.tab || (project.url ? "Overview" : "Source Code"));
  const [network, setNetwork] = useState([]);
  const [events, setEvents] = useState([]);
  const [code, setCode] = useState(project.initialCode || emptyCode);
  const [page, setPage] = useState(null);

  // API Runner + RapidAPI Postman Hub
  const [reqMethod, setReqMethod] = useState("GET");
  const [reqUrl, setReqUrl] = useState(project.url);
  const [reqHeaders, setReqHeaders] = useState('{\n  "Accept": "application/json"\n}');
  const [bearer,setBearer]=useState("");
  const [params,setParams]=useState("");
  const [expected,setExpected]=useState("200");
  const [notice,setNotice]=useState(project.localOnly?"Local folder · Only the analysis is available for export. No files are uploaded.":"");
  const [reqBody, setReqBody] = useState("{}");
  const [reqMode, setReqMode] = useState("server");
  const [reply, setReply] = useState(null);
  const [pmPath, setPmPath] = useState("/");
  const [pmMethod, setPmMethod] = useState("GET");
  const [pmResult, setPmResult] = useState(null);

  // Source repo input pre-filled from project.repo
  const [repoInput, setRepoInput] = useState(project.repo || "");
  const [query, setQuery] = useState("");

  // Groq Dual-Agent AI (Planner + Writer) + Real-Time News RAG
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState("");
  const [includeNews, setIncludeNews] = useState(false);
  const [newsQuery, setNewsQuery] = useState("technology");
  const [newsData, setNewsData] = useState(null);

  // Saved Reports
  const [savedReports, setSavedReports] = useState([]);
  const [reportLabel, setReportLabel] = useState("");

  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const harRef = useRef(null);
  const folderRef = useRef(null);

  const { summary, findings } = insights(network, events, code);
  const has = network.length + events.length + code.files > 0 || Boolean(page);

  const run = useCallback(
    async (task, fn) => {
      if (busy) return;
      setError("");
      if(!project.localOnly)setNotice("");
      setBusy(task);
      try {
        await fn();
      } catch (e) {
        setError(e.message || "Request failed. Check your configuration and try again.");
      } finally {
        setBusy("");
      }
    },
    [busy],
  );

  const loadReports = useCallback(async () => {
    try {
      const data = await api(`projects/${project.id}/reports`);
      setSavedReports(data.reports || []);
    } catch(e) { setError(e.message); }
  }, [project.id]);

  // Automatically inspect the project URL once when opening a project with no evidence yet.
  useEffect(() => {
    if(!project.localOnly) loadReports();
  }, [loadReports]);
  function restore(r) {
    const data=r.payload || {};
    setNetwork(data.network || []);
    setEvents(data.events || []);
    setPage(data.page || null);
    setCode(data.code || emptyCode);
    setMessages(data.messages || []);
    setNotice("Loaded report · "+r.label);
    setTab("Overview");
  }
  const opened=useRef(false);
  useEffect(()=>{
    if(project.report && !opened.current && savedReports.length){
      const selected=savedReports.find(r=>r.id===project.report);
      if(selected)restore(selected);
      opened.current=true;
    }
  },[savedReports,project.report]);

  useEffect(() => {
    if(project.report)return;
    if (project.repo) {
      run("Importing public GitHub source", async () => {
        setCode(await api("github/repo", { repo: project.repo }));
      });
    }
    if (project.url && !page && !network.length && !busy) {
      api("analyze/url", { url: project.url })
        .then((data) => {
          setPage(data);
          setNetwork((n) =>
            n.length
              ? n
              : [
                  {
                    ...requestRow({
                      url: data.url,
                      method: "GET",
                      status: data.status,
                      ms: data.ms,
                    }),
                    source: "Auto Inspect",
                  },
                ],
          );
        })
        .catch(e => setError(e.message));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  function analyzeServerUrl() {
    return run("Analyzing URL, HTML SEO & security headers", async () => {
      const data = await api("analyze/url", { url: project.url });
      setPage(data);
      setNetwork((n) =>
        [
          ...n,
          {
            ...requestRow({
              url: data.url,
              method: "GET",
              status: data.status,
              ms: data.ms,
            }),
            source: "Analyze",
          },
        ].slice(-500),
      );
    });
  }

  function sendApiRequest(e) {
    e.preventDefault();
    return run("Sending API request", async () => {
      const endpoint=new URL(apiTarget(reqUrl, project.url));
      for(const [key,value] of new URLSearchParams(params)) endpoint.searchParams.append(key,value);
      const cleanUrl=apiTarget(endpoint.href);
      if(endpoint.origin===location.origin)throw Error("Use a separate test application.");
      let headersObj = {};
      if (reqHeaders.trim()) {
        try {
          headersObj = JSON.parse(reqHeaders);
        } catch {
          throw Error("Headers must be a valid JSON object.");
        }
      }
      if (!headersObj || typeof headersObj!=="object" || Array.isArray(headersObj) || Object.values(headersObj).some(v=>typeof v!=="string")) throw Error("Headers must contain string values.");
      if(bearer.trim()) headersObj.Authorization="Bearer "+bearer.trim();
      setReply(null);

      if (reqMode === "server") {
        const bodyVal = !["GET", "HEAD"].includes(reqMethod) && reqBody.trim() ? reqBody : undefined;
        const data = await api("proxy-request", {
          url: cleanUrl,
          method: reqMethod,
          headers: headersObj,
          body: bodyVal,
        });
        setReply(data);
        setNetwork((n) =>
          [
            ...n,
            {
              ...requestRow({
                url: data.url,
                method: data.method,
                status: data.status,
                ms: data.ms,
              }),
              source: "API Runner",
            },
          ].slice(-500),
        );
      } else {
        const opts = {
          method: reqMethod,
          credentials: "omit",
          cache: "no-store",
          mode: "cors",
          redirect: "manual",
          headers: headersObj,
          signal: AbortSignal.timeout(15000),
        };
        if (!["GET", "HEAD"].includes(reqMethod) && reqBody.trim()) opts.body = reqBody;
        const start = performance.now();
        let res;
        try {
          res = await fetch(cleanUrl, opts);
        } catch {
          const ms = Math.round(performance.now() - start);
          setNetwork((n) =>
            [
              ...n,
              {
                ...requestRow({ url: cleanUrl, method: reqMethod, status: 0, ms }),
                source: "Browser",
              },
            ].slice(-500),
          );
          throw Error(
            "Browser blocked response (CORS or network error). Switch to 'Server Proxy' mode.",
          );
        }
        const ms = Math.round(performance.now() - start);
        const type = res.headers.get("content-type") || "";
        const preview = /text\/|json|xml/i.test(type)
          ? await textPreview(res)
          : { text: "Binary/non-text body omitted.", limited: false };
        const respHeaders = {};
        res.headers.forEach((v, k) => (respHeaders[k] = v));
        setReply({
          url: cleanUrl,
          method: reqMethod,
          status: res.status,
          ms,
          contentType: type,
          headers: respHeaders,
          body: preview.text,
          limited: preview.limited,
        });
        setNetwork((n) =>
          [
            ...n,
            {
              ...requestRow({ url: cleanUrl, method: reqMethod, status: res.status, ms }),
              source: "Browser",
            },
          ].slice(-500),
        );
      }
    });
  }

  function runRapidPostman(e) {
    e.preventDefault();
    return run("Calling RapidAPI Postman Hub", async () => {
      const data = await api("postman/rapid", { path: pmPath, method: pmMethod });
      setPmResult(data);
    });
  }

  function loadNews(customQuery) {
    return run("Fetching real-time World & Tech news", async () => {
      const q = customQuery ?? newsQuery;
      const data = await api(`news?q=${encodeURIComponent(q)}&limit=8`);
      setNewsData(data);
    });
  }

  function importReport(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    run("Importing capture", async () => {
      if (file.size > 10 * 1024 * 1024) throw Error("File limit is 10 MB.");
      const report = readReport(await file.text());
      setNetwork((n) =>
        [...n, ...report.network.map((x) => ({ ...x, source: report.source }))].slice(-500),
      );
      setEvents((l) => [...l, ...report.events].slice(-200));
      setTab("Network");
    });
  }

  function saveSnapshot() {
    return run("Saving diagnostic snapshot", async () => {
      const label = reportLabel.trim() || `${project.name} · ${new Date().toLocaleString()}`;
      const created = await api(`projects/${project.id}/reports`, {
        label,
        summary,
        payload: {
          code,
          messages: messages.slice(-3).map(({question,answer,plan,writerModel,plannerModel})=>({question,answer,plan,writerModel,plannerModel})),
          network: network.slice(-150),
          events: events.slice(-80),
          findings,
          page,
        },
      });
      setSavedReports((prev) => [created, ...prev]);
      setReportLabel("");
      setNotice("Saved · "+label);
    });
  }

  function exportReport() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            project: { name: project.name, url: project.url, envType: project.envType },
            messages,
            exportedAt: new Date().toISOString(),
            network,
            events,
            summary,
            findings,
            page,
            code,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "wingos"}-report.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function askGroqAI(e) {
    e.preventDefault();
    const q = prompt.trim();
    if (!q) return;
    return run("Running Groq Planner → Manager pipeline", async () => {
      const data = await api("explain", {
        question: q,
        summary,
        checks:checksFor(page,summary,findings),
        statusGroups: network.filter(r => !r.status || r.status >= 400).slice(0, 12)
          .map(r => ({ status: r.status, method: r.method, ms: r.ms })),
        includeNews,
        newsQuery,
      });
      setMessages((h) => [...h, { question: q, ...data }]);
      setPrompt("");
    });
  }

  const metricCards = [
    ["Requests", network.length, "Network"],
    ["Failed / Unreadable", summary.failed, "Network"],
    ["Console Errors", summary.errors, "Console"],
    ["Mapped Routes", code.routes.length, "Source Code"],
  ];

  return (
    <main className="studio">
      <header className="workHeader">
        <Brand />
        <div className="crumb row gap">
          <ChevronRight size={15} />
          <Box size={15} />
          <strong>{project.name}</strong>
          <span className={"envBadge " + (project.envType || "local")}>
            {project.envType || "local"}
          </span>
        </div>
        <div className="row gap push">
          <Agents/>
          <button className="btn small secondary" onClick={onExit}>
            <ArrowLeft size={15} /> Projects
          </button>
        </div>
      </header>

      <aside className="rail">
        <div className="railTop label">Debug Studio</div>
        {tabs.map(([name, Icon]) => (
          <button
            key={name}
            aria-label={name}
            className={tab === name ? "active" : ""}
            onClick={() => {
              setError("");
              setTab(name);
            }}
          >
            <Icon size={17} />
            <span>{name}</span>
            {name === "Console" && summary.errors > 0 && (
              <em className="badgeCount">{summary.errors}</em>
            )}
          </button>
        ))}
        <a className="studioTools" href="/tools" target="_blank" rel="noopener noreferrer">Tools ↗</a>
      </aside>

      <section className="desk">
        <div className="row spread workTitle stack">
          <div>
            <h1>{tab}</h1>
            <p className="mono">{project.url || project.repo}</p>
          </div>
          <div className="row gap">
            <button
              className="btn secondary small"
              disabled={!has || !!busy || project.localOnly}
              onClick={saveSnapshot}
            >
              <Save size={14} /> Save
            </button>
            <button
              className="btn secondary small"
              disabled={!has}
              onClick={exportReport}
            >
              <Download size={14} /> Export JSON
            </button>
          </div>
        </div>

        {notice && <p className="hint" role="status">{notice}</p>}
        {error && (
          <div role="alert" className="alert">
            {error}
          </div>
        )}
        {busy && (
          <div role="status" className="busyBar">
            <Loader2 size={14} className="spin orange" /> {busy}…
          </div>
        )}

        <input hidden type="file" accept=".har,.json" ref={harRef} onChange={importReport} />

        {/* OVERVIEW */}
        {tab === "Overview" && (
          <div className="flow">
            <div className="surface pad startRow">
              <div>
                <h2>Inspect {project.name}</h2>
                <p>
                  Analyze HTTP responses, HTML SEO metadata, security headers, API endpoints,
                  and ask Wing AI to explain errors.
                </p>
              </div>
              <div className="row gap wrap">
                <button className="btn small" disabled={!project.url || !!busy} onClick={analyzeServerUrl}>
                  Analyze URL <ArrowRight size={14} />
                </button>
                <button
                  className="btn small secondary"
                  onClick={() => setTab("API & Postman")}
                >
                  <Send size={14} /> Test API
                </button>
                <button
                  className="btn small secondary"
                  onClick={() => harRef.current.click()}
                >
                  <Upload size={14} /> Import HAR
                </button>
              </div>
            </div>

            {page && (
              <div className="surface pad">
                <div className="row spread">
                  <h3>Live Response Snapshot</h3>
                  <span className="mono orange">
                    HTTP {page.status} · {page.ms} ms · {page.type}
                  </span>
                </div>
                {page.html && (
                  <p style={{ marginTop: 10 }}>
                    <strong>{page.html.title || "No <title> found"}</strong> — Description{" "}
                    {page.html.description ? "OK" : "Missing"} · {page.html.h1} H1 ·{" "}
                    {page.html.images} images ({page.html.missingAlt} missing alt) · Viewport{" "}
                    {page.html.viewport ? "OK" : "Missing"}
                  </p>
                )}
              </div>
            )}

            <Evidence network={network} events={events} page={page} code={code}/>
            <div className="metrics">
              {metricCards.map(([label, val, dest]) => (
                <button key={label} className="surface" onClick={() => setTab(dest)}>
                  <span>{label}</span>
                  <strong>{val}</strong>
                  <ArrowUpRight size={15} />
                </button>
              ))}
            </div>

            <div className="overviewGrid">
              <div className="surface">
                <div className="row spread pad">
                  <h3>Recent requests</h3>
                  <button className="textLink" onClick={() => setTab("Network")}>
                    View all <ArrowRight size={14} />
                  </button>
                </div>
                <RequestTable rows={network.slice(-8).reverse()} />
              </div>
              <Results findings={findings} has={has} />
            </div>

            <ConnectBridge url={project.url} setEvents={setEvents} setNetwork={setNetwork} />
          </div>
        )}

        {/* API & RAPIDAPI POSTMAN */}
        {tab === "API & Postman" && (
          <div className="flow">
            <form onSubmit={sendApiRequest} className="surface pad flow">
              <div className="row spread stack">
                <h3>API Request Runner</h3>
                <div className="modeToggle">
                  <button
                    type="button"
                    className={reqMode === "server" ? "active" : ""}
                    onClick={() => setReqMode("server")}
                  >
                    Server Proxy
                  </button>
                  <button
                    type="button"
                    className={reqMode === "browser" ? "active" : ""}
                    onClick={() => setReqMode("browser")}
                  >
                    Browser Direct
                  </button>
                </div>
              </div>
              <p className="hint">1. Choose a method and endpoint. 2. Review headers, authorization and body. 3. Send and compare the status. Server Proxy forwards your input through WingOS.</p>
              <div className="row gap requestBar">
                <select
                  aria-label="HTTP Method"
                  value={reqMethod}
                  onChange={(e) => setReqMethod(e.target.value)}
                >
                  {["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                <input
                  aria-label="Request URL"
                  value={reqUrl}
                  onChange={(e) => {setReqUrl(e.target.value);setBearer("");}}
                  placeholder="https://api.example.com/v1/users?page=1"
                  required
                />
                <button className="btn small" disabled={!!busy}>
                  <Play size={13} /> Send
                </button>
              </div>
              <div className="twoColForm">
                <label>Query parameters<input value={params} placeholder="page=1&limit=10" onChange={e=>setParams(e.target.value)}/></label>
                <label>Bearer token<input type="password" autoComplete="off" value={bearer} placeholder="Optional · never saved in reports" onChange={e=>setBearer(e.target.value)}/></label>
                <label>Expected status<input type="number" min="100" max="599" required value={expected} onChange={e=>setExpected(e.target.value)}/></label>
                <label>
                  Headers (JSON)
                  <textarea
                    rows={4}
                    className="mono"
                    value={reqHeaders}
                    onChange={(e) => setReqHeaders(e.target.value)}
                  />
                </label>
                {!["GET", "HEAD"].includes(reqMethod) && (
                  <label>
                    Request Body
                    <textarea
                      rows={4}
                      className="mono"
                      value={reqBody}
                      onChange={(e) => setReqBody(e.target.value)}
                    />
                  </label>
                )}
              </div>
              {reply && (
                <div className="flow">
                  <div className="row spread">
                    <span className="mono orange">
                      {Number(expected)===reply.status?"PASS":"FAIL"} · Expected {expected} · HTTP {reply.status} · {reply.ms} ms · {reply.contentType || "unknown"}
                    </span>
                    {reply.limited && <span className="dim mono">Truncated preview</span>}
                  </div>
                  <pre className="response">{reply.body || "(empty body)"}</pre>
                </div>
              )}
            </form>

            {/* API Collection Proxy */}
            <form onSubmit={runRapidPostman} className="surface pad flow">
              <div className="row spread stack">
                <div>
                  <h3>API Collection Proxy</h3>
                  <p className="hint">
                    Send requests through the API proxy endpoint.
                  </p>
                </div>
                <span className={"statusPill " + (providers.postman ? "ok" : "warn")}>
                  {providers.postman ? "Configured" : "Unavailable"}
                </span>
              </div>
              <p className="hint">1. Choose a method and endpoint. 2. Review headers, authorization and body. 3. Send and compare the status. Server Proxy forwards your input through WingOS.</p>
              <div className="row gap requestBar">
                <select
                  value={pmMethod}
                  onChange={(e) => setPmMethod(e.target.value)}
                  aria-label="Postman RapidAPI method"
                >
                  {["GET", "POST", "PUT", "DELETE"].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                <input
                  value={pmPath}
                  onChange={(e) => setPmPath(e.target.value)}
                  placeholder="/collections"
                  aria-label="Postman RapidAPI path"
                />
                <button className="btn small secondary" disabled={!!busy || !providers.postman}>
                  Call Hub
                </button>
              </div>
              {pmResult && (
                <div className="flow">
                  <span className="mono orange">
                    HTTP {pmResult.status} · {pmResult.host}
                    {pmResult.path}
                  </span>
                  <pre className="response">
                    {typeof pmResult.data === "string"
                      ? pmResult.data
                      : JSON.stringify(pmResult.data, null, 2)}
                  </pre>
                </div>
              )}
            </form>
          </div>
        )}

        {/* NETWORK */}
        {tab === "Network" && (
          <div className="surface">
            <div className="row pad gap spread tableTools">
              <input
                placeholder="Filter by method, path, or status…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className="row gap">
                <button
                  className="btn small secondary"
                  onClick={() => harRef.current.click()}
                >
                  <Upload size={14} /> Import HAR / JSON
                </button>
                <button
                  className="icon"
                  aria-label="Clear network logs"
                  onClick={() => setNetwork([])}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
            <RequestTable
              rows={network
                .filter((x) =>
                  `${x.method} ${x.path} ${x.status}`
                    .toLowerCase()
                    .includes(query.toLowerCase()),
                )
                .reverse()}
            />
          </div>
        )}

        {/* CONSOLE */}
        {tab === "Console" && (
          <div className="flow">
            <ConnectBridge url={project.url} setEvents={setEvents} setNetwork={setNetwork} />
            <div className="surface pad">
              <div className="row spread">
                <h3>Console Events ({events.length})</h3>
                <button className="icon" aria-label="Clear console" onClick={() => setEvents([])}>
                  <Trash2 />
                </button>
              </div>
              {events.length ? (
                events.map((x, i) => (
                  <div className="event mono" key={i}>
                    <span className="orange">{x.kind}</span>
                    {x.message}
                  </div>
                ))
              ) : (
                <p className="hint">No events yet. Paste console output below or connect the bridge.</p>
              )}
            </div>
            <form
              className="surface pad flow"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const lines = String(new FormData(form).get("logs") || "")
                  .split("\n")
                  .filter((s) => s.trim())
                  .map((message) =>
                    eventRow({
                      message,
                      kind: /error|failed|exception/i.test(message) ? "error" : "log",
                    }),
                  );
                setEvents((l) => [...l, ...lines].slice(-200));
                form.reset();
              }}
            >
              <textarea
                name="logs"
                rows={5}
                maxLength={24000}
                placeholder="Paste sanitized console logs or stack traces…"
                required
              />
              <button className="btn small">Add Console Lines</button>
            </form>
          </div>
        )}

        {/* BUILT-IN SEO & SECURITY (NO EXTRA API KEYS NEEDED) */}
        {tab === "SEO & Security" && (
          <div className="flow">
            <div className="surface pad startRow">
              <div>
                <h2>Built-in SEO &amp; Security Headers Audit</h2>
                <p>{project.url ? "Uses the WingOS server." : "Add a URL in Projects → Edit to enable this check."}</p>
              </div>
              <button className="btn small" disabled={!project.url || !!busy} onClick={analyzeServerUrl}>
                Run Audit <ArrowRight size={14} />
              </button>
            </div>

            {page && (
              <div className="overviewGrid">
                <div className="surface pad flow">
                  <h3>On-Page SEO Audit</h3>
                  {page.html ? (
                    <div className="kvGrid mono">
                      <div><span>Title</span><strong>{page.html.title || "Missing"}</strong></div>
                      <div><span>Meta Description</span><strong>{page.html.description ? page.html.descriptionText : "Missing"}</strong></div>
                      <div><span>Canonical</span><strong>{page.html.canonical || "Missing"}</strong></div>
                      <div><span>OpenGraph Title</span><strong>{page.html.ogTitle || "Missing"}</strong></div>
                      <div><span>OpenGraph Image</span><strong>{page.html.ogImage ? "Present" : "Missing"}</strong></div>
                      <div><span>Viewport Meta</span><strong>{page.html.viewport ? "Present" : "Missing"}</strong></div>
                      <div><span>Language</span><strong>{page.html.lang || "Missing"}</strong></div>
                      <div><span>Headings</span><strong>{page.html.h1} H1 · {page.html.h2} H2</strong></div>
                      <div><span>Images</span><strong>{page.html.images} total · {page.html.missingAlt} missing alt</strong></div>
                      <div><span>Links / Scripts</span><strong>{page.html.links} links · {page.html.scripts} scripts</strong></div>
                    </div>
                  ) : (
                    <p className="hint">Response content-type is {page.type}, not HTML.</p>
                  )}
                </div>

                <div className="surface pad flow">
                  <h3>Response details</h3>
                  <div className="kvGrid mono">
                    <div><span>Headers received</span><strong>{page.ms} ms</strong></div>
                    <div><span>Inspection time</span><strong>{page.totalMs??"—"} ms</strong></div>
                    {Object.entries(page.responseHeaders||{}).map(([k,v])=><div key={k}><span>{k}</span><strong>{v}</strong></div>)}
                    {page.html&&<div><span>Robots</span><strong>{page.html.robots||"No directive"}</strong></div>}
                  </div>
                  {page.limited&&<p>Partial HTML analysis · response exceeded the scan limit.</p>}
                  <h3>Security Headers</h3>
                  <div className="kvGrid mono">
                    <div><span>CSP</span><strong>{page.security?.contentSecurityPolicy ? "Present" : "Missing"}</strong></div>
                    <div><span>HSTS</span><strong>{page.security?.strictTransportSecurity ? "Present" : "Missing"}</strong></div>
                    <div><span>X-Frame-Options</span><strong>{page.security?.xFrameOptions || "Missing"}</strong></div>
                    <div><span>X-Content-Type-Options</span><strong>{page.security?.xContentTypeOptions || "Missing"}</strong></div>
                    <div><span>Referrer-Policy</span><strong>{page.security?.referrerPolicy || "Missing"}</strong></div>
                    <div><span>Permissions-Policy</span><strong>{page.security?.permissionsPolicy ? "Present" : "Missing"}</strong></div>
                    <div><span>CORS Allow-Origin</span><strong>{page.security?.corsOrigin || "None"}</strong></div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SOURCE CODE */}
        {tab === "Source Code" && (
          <div className="flow">
            <section className="surface pad flow">
              <h2>Connect Source Code</h2>
              <p>
                Review possible route handlers. With a project URL, choose Prepare to edit a request before sending it. Imported code is never executed.
              </p>
              <input
                hidden
                type="file"
                multiple
                webkitdirectory=""
                ref={folderRef}
                onChange={(e) => {
                  const files = [...e.target.files];
                  e.target.value = "";
                  if (files.length) {
                    run("Scanning local folder", async () => setCode(await fromFolder(files)));
                  }
                }}
              />
              <button
                className="btn small secondary"
                disabled={!!busy}
                onClick={() => folderRef.current.click()}
              >
                <FolderCode size={15} /> Choose Local Folder
              </button>
              <form
                className="row gap stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  run("Analyzing GitHub repository", async () => {
                    const data = await api("github/repo", { repo: repoInput });
                    setCode(data);
                  });
                }}
              >
                <input
                  value={repoInput}
                  onChange={(e) => setRepoInput(e.target.value)}
                  placeholder="owner/repository or https://github.com/owner/repo"
                  required
                />
                <button className="btn small" disabled={!!busy}>
                  Analyze Public Repo <ArrowRight size={14} />
                </button>
              </form>
            </section>

            <section className="surface">
              <div className="pad">
                <h3>Detected Route Handlers ({code.routes.length})</h3>
                <p className="hint">
                  {code.files} of {code.available || 0} eligible files scanned.
                  {code.truncated && " GitHub returned a partial tree."}
                  {code.repo && " Public import includes up to 18 JS/TS files."}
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
                      <th>Request</th>
                    </tr>
                  </thead>
                  <tbody>
                    {code.routes.map((x, i) => (
                      <tr key={i}>
                        <td className="orange">{x.method}</td>
                        <td>{x.timings || x.protocol || x.bytes!=null ? <details>
                <summary>{x.path}</summary>
                <div className="flow pad">
                  <strong>{x.protocol} {x.bytes!=null && x.bytes+" bytes"}</strong>
                  {Object.entries(x.timings||{}).map(([phase,time])=><div key={phase}>{phase} · {time} ms</div>)}
                </div>
              </details> : x.path}</td>
                        <td>{code.repo && code.commit ? <a target="_blank" rel="noopener noreferrer"
                          href={`https://github.com/${code.repo}/blob/${code.commit}/${x.file.split("/").map(encodeURIComponent).join("/")}#L${x.line}`}>{x.file} ↗</a> : x.file}</td>
                        <td>{x.line}</td>
                        <td>{project.url && /^\/(?!\/)/.test(x.path) &&
                          <button className="textLink" onClick={() => {
                            const endpoint = new URL(x.path, project.url);
                            if (endpoint.origin !== new URL(project.url).origin) return;
                            setReqMethod(x.method === "ANY" ? "GET" : x.method);
                            setBearer("");setParams("");setReqUrl(endpoint.href);
                            setReqHeaders('{"Accept":"application/json"}');
                            setReqBody("{}");
                            setReply(null);
                            setTab("API & Postman");
                          }}>Prepare</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <Results findings={findings} has={has} />
          </div>
        )}

        {/* WING AI (GROQ PLANNER -> WRITER) & REAL-TIME NEWS */}
        {tab === "Wing AI & News" && (
          <div className="flow">
            <Results findings={findings} has={has} />

            <section className="surface pad flow">
              <div className="row spread stack">
                <div>
                  <h2>Wing AI Diagnosis</h2>
                  <p className="hint">
                    Send your question, flagged checks, response status and timing summaries to Groq. Raw logs and source files stay out of this request.
                  </p>
                </div>
                <span className={"statusPill " + (providers.ai ? "ok" : "warn")}>
                  {providers.ai ? "Configured" : "Unavailable"}
                </span>
              </div>

              <button className="btn secondary small" disabled={!has} onClick={()=>setPrompt("Prioritize the observed failures, identify possible bugs and give a verification step for each fix.")}>Prepare a diagnosis</button>
              <p className="hint">Checks to include · {checksFor(page,summary,findings).join(", ")||"No flagged checks"}</p>
              {messages.map((m, i) => (
                <article className="finding flow" key={i}>
                  <div className="row spread stack">
                    <strong>{m.question}</strong>
                    <span className="mono dim">
                      Wing AI{m.newsUsed ? ` · ${m.newsUsed} news refs` : ""}
                    </span>
                  </div>
                  {m.plan && (
                    <details>
                      <summary className="mono orange">Step 1: Planner Analysis ({m.plannerModel})</summary>
                      <p className="answer" style={{ marginTop: 8 }}>{m.plan}</p>
                    </details>
                  )}
                  <strong>Manager · {m.writerModel}</strong>
                  <p className="answer">{m.answer}</p>
                </article>
              ))}

              <form className="flow" onSubmit={askGroqAI}>
                <textarea
                  value={prompt}
                  rows={3}
                  maxLength={1000}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Ask anything about your debugging logs or tech/world context (English, Hindi, or Hinglish)…"
                  required
                />
                <div className="row gap wrap">
                  <label className="check" style={{ margin: 0 }}>
                    <input
                      type="checkbox"
                      checked={includeNews}
                      disabled={!providers.news}
                      onChange={(e) => setIncludeNews(e.target.checked)}
                    />
                    Include live World &amp; Tech news context
                  </label>
                  <input
                    value={newsQuery}
                    onChange={(e) => setNewsQuery(e.target.value)}
                    placeholder="News topic (e.g. technology)"
                    style={{ maxWidth: 220 }}
                  />
                </div>
                <button
                  className="btn small"
                  disabled={!providers.ai || !!busy || !prompt.trim()}
                >
                  <Send size={14} /> Run Planner → Manager
                </button>
              </form>
            </section>

            {/* Real-Time World & Tech News Feed (RapidAPI) */}
            <section className="surface pad flow">
              <div className="row spread stack">
                <div>
                  <h3 className="row gap">
                    <Newspaper size={18} className="orange" /> Daily World &amp; Tech News Feed
                  </h3>
                  <p className="hint">
                    Live world and tech headlines to add up-to-date context to Wing AI.
                  </p>
                </div>
                <div className="row gap wrap">
                  <button
                    className="btn small secondary"
                    disabled={!providers.news || !!busy}
                    onClick={() => loadNews("")}
                  >
                    Random News
                  </button>
                  <button
                    className="btn small"
                    disabled={!providers.news || !!busy}
                    onClick={() => loadNews(newsQuery || "technology")}
                  >
                    Fetch “{newsQuery || "technology"}”
                  </button>
                </div>
              </div>

              {newsData && (
                <div className="flow">
                  <span className="mono dim">
                    Topic: {newsData.query} · {newsData.articles.length} headlines
                  </span>
                  <div className="intGrid">
                    {newsData.articles.map((a, idx) => (
                      <article key={idx} className="intCard">
                        <strong>{a.title}</strong>
                        <p className="dim">{a.snippet}</p>
                        <div className="row spread">
                          <span className="mono dim" style={{ fontSize: 11 }}>{a.source}</span>
                          {a.link && (
                            <a href={a.link} target="_blank" rel="noreferrer" className="textLink orange">
                              Read <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* SAVED REPORTS */}
        {tab === "Reports" && (
          <div className="flow">
            <div className="surface pad startRow">
              <input
                value={reportLabel}
                onChange={(e) => setReportLabel(e.target.value)}
                placeholder="Snapshot label (e.g., After API fix)"
                style={{ maxWidth: 360 }}
              />
              <button className="btn small" disabled={!has || !!busy || project.localOnly} onClick={saveSnapshot}>
                <Save size={14} /> Save Current Snapshot
              </button>
            </div>
            <div className="surface pad flow">
              <p className="hint">Snapshots include up to 150 requests, 80 console events, route findings and the last three AI answers. Review sensitive details before saving.</p>
              <h3>Saved Snapshots ({savedReports.length})</h3>
              {savedReports.length ? (
                savedReports.map((r) => (
                  <article key={r.id} className="finding row spread gap stack">
                    <div>
                      <strong>{r.label}</strong>
                      <p className="mono dim">
                        {new Date(r.created).toLocaleString()} · {r.summary?.requests ?? 0} req ·{" "}
                        {r.summary?.failed ?? 0} failed · {r.summary?.errors ?? 0} errors
                      </p>
                    </div>
                    <div className="row gap">
                      <button
                        className="btn small secondary"
                        onClick={()=>restore(r)}
                      >
                        Load
                      </button>
                      <button
                        className="icon"
                        aria-label="Delete snapshot"
                        onClick={async () => {
                          await api(`projects/${project.id}/reports/${r.id}`, null, "DELETE").catch(
                            e => setError(e.message),
                          );
                          loadReports();
                        }}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                <p className="hint">No saved reports yet for this project.</p>
              )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
