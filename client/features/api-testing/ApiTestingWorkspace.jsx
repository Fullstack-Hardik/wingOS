"use client";
import { readPreview } from "./preview.mjs";
import { useEffect, useMemo, useState } from "react";
import {
  Play,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  XCircle,
  Clock,
  FolderOpen,
  KeyRound,
} from "lucide-react";
import { api } from "../../lib/api.mjs";
import { apiTarget } from "../../lib/inspect.mjs";

const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

const descriptions = {
  GET: "Read a resource without changing it.", POST: "Submit data or create a record.",
  PUT: "Replace an existing record.", PATCH: "Update selected fields.",
  DELETE: "Remove a resource. Check the address before sending.",
  HEAD: "Read response headers only.", OPTIONS: "Ask which operations the server supports."
};


function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function interpolate(str, vars = []) {
  return String(str || "").replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, k) => {
    const match = vars.find((v) => v.key === k && v.enabled !== false);
    return match ? match.value : `{{${k}}}`;
  });
}

function evalPath(obj, pathStr) {
  return String(pathStr || "")
    .split(".")
    .filter(Boolean)
    .reduce((cur, seg) => (cur != null && typeof cur === "object" ? cur[seg] : undefined), obj);
}

export default function ApiTestingWorkspace(props) {
  return <RequestWorkspace key={props.projectId} {...props} />;
}

function RequestWorkspace({ projectUrl = "", onRecordNetwork = null, projectId, routes = [] }) {
  const [routeQuery,setRouteQuery]=useState("");
  const [timeoutSeconds,setTimeoutSeconds]=useState(15);
  const [copied,setCopied]=useState("");
  const STORE_COL = "wingos_api_collections_v2:" + projectId;
  const STORE_HIST = "wingos_api_history_v2:" + projectId;
  const [method, setMethod] = useState("GET");
  const [url, setUrl] = useState(projectUrl || "");
  const [mode, setMode] = useState("server"); // "server" | "browser"
  const [reqTab, setReqTab] = useState("params"); // params | headers | auth | body | assert | env
  const [resTab, setResTab] = useState("body"); // body | headers | assertions

  const [params, setParams] = useState([{ key: "", value: "", enabled: true }]);
  const [headers, setHeaders] = useState([{ key: "Accept", value: "application/json", enabled: true }]);
  const [authType, setAuthType] = useState("none"); // none | bearer | basic | apikey
  const [authToken, setAuthToken] = useState("");
  const [authKeyName, setAuthKeyName] = useState("X-Api-Key");
  const [bodyType, setBodyType] = useState("json"); // json | form | raw
  const [bodyText, setBodyText] = useState("");
  const [assertions, setAssertions] = useState([
    { id: "a1", type: "status_equals", target: "200" },
    { id: "a2", type: "time_lt", target: "2000" },
  ]);

  const [envVars, setEnvVars] = useState([]);
  const [collections, setCollections] = useState([]);
  const [history, setHistory] = useState([]);
  const [saveName, setSaveName] = useState("");

  const [reply, setReply] = useState(null);
  const [assertResults, setAssertResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setEnvVars(
      [
        { key: "BASE_URL", value: projectUrl ? projectUrl.replace(/\/+$/, "") : "", enabled: true },
      ],
    );
    setCollections(loadJson(STORE_COL, []));
    setHistory(loadJson(STORE_HIST, []));
  }, [projectUrl]);

  useEffect(() => {
    if (projectUrl && !url) setUrl(projectUrl);
  }, [projectUrl, url]);

  function resetRequest() {
    setParams([]);
    setHeaders([]);
    setAuthType("none");
    setAuthToken("");
    setBodyText("");
    setReply(null);
    setError("");
    setAssertResults([]);
  }

  const persist = (k, val) => {
    try {
      localStorage.setItem(k, JSON.stringify(val));
    } catch {}
  };

  const resolvedUrl = useMemo(() => {
    const base = interpolate(url, envVars);
    try {
      const u = new URL(apiTarget(base, projectUrl));
      for (const p of params) {
        if (p.enabled && p.key.trim()) u.searchParams.set(interpolate(p.key.trim(), envVars), interpolate(p.value, envVars));
      }
      return u.href;
    } catch {
      return base;
    }
  }, [url, params, envVars, projectUrl]);

  function buildHeaders() {
    const h = {};
    for (const row of headers) {
      if (row.enabled && row.key.trim()) {
        h[interpolate(row.key.trim(), envVars)] = interpolate(row.value, envVars);
      }
    }
    if (authType === "bearer" && authToken.trim()) {
      h["Authorization"] = `Bearer ${authToken.trim()}`;
    } else if (authType === "basic" && authToken.trim()) {
      h["Authorization"] = `Basic ${btoa(authToken.trim())}`;
    } else if (authType === "apikey" && authKeyName.trim() && authToken.trim()) {
      h[authKeyName.trim()] = authToken.trim();
    }
    if (!["GET", "HEAD"].includes(method) && bodyType === "json" && !Object.keys(h).some((k) => k.toLowerCase() === "content-type")) {
      h["Content-Type"] = "application/json";
    }
    if (!["GET", "HEAD"].includes(method) && bodyType === "form" && !Object.keys(h).some((k) => k.toLowerCase() === "content-type")) {
      h["Content-Type"] = "application/x-www-form-urlencoded";
    }
    return h;
  }

  function runAssertions(res) {
    let parsedJson = null;
    try {
      parsedJson = JSON.parse(res.body || "");
    } catch {}
    return assertions.map((a) => {
      if (a.type === "status_equals") {
        const expected = Number(a.target);
        const pass = res.status === expected;
        return { label: `Status === ${expected}`, actual: res.status, pass };
      }
      if (a.type === "time_lt") {
        const max = Number(a.target);
        const pass = typeof res.ms === "number" && res.ms < max;
        return { label: `Response time < ${max} ms`, actual: `${res.ms} ms`, pass };
      }
      if (res.limited || res.omitted) return { label: a.type, actual: "Incomplete body", pass: false };
      if (a.type === "body_contains") {
        const pass = String(res.body || "").includes(a.target);
        return { label: `Body contains "${a.target}"`, actual: pass ? "found" : "missing", pass };
      }
      if (a.type === "json_exists") {
        const v = parsedJson ? evalPath(parsedJson, a.target) : undefined;
        return { label: `JSON path "${a.target}" exists`, actual: v !== undefined ? String(v).slice(0, 40) : "undefined", pass: v !== undefined };
      }
      return { label: a.type, actual: "n/a", pass: false };
    });
  }

  async function sendRequest(e) {
    e.preventDefault();
    setError("");
    setCopied("");
    setBusy(true);
    setReply(null);
    setAssertResults([]);
    try {
      if (/\/:[\w-]+|\{\{/.test(url.replace(/\{\{[^}]+\}\}/g, token=>interpolate(token,envVars)))) throw Error("Replace route parameters and unresolved variables first.");
      const cleanUrl = apiTarget(resolvedUrl, projectUrl);
      const reqHeaders = buildHeaders();
      const sendBody = !["GET", "HEAD"].includes(method) && bodyText.trim() ? interpolate(bodyText, envVars) : undefined;
      let resData;
      if (mode === "server") {
        resData = await api("proxy-request", {
          url: cleanUrl,
          method,
          headers: reqHeaders,
          body: sendBody,
        });
      } else {
        const t0 = performance.now();
        const r = await fetch(cleanUrl, {
          method,
          headers: reqHeaders,
          body: sendBody,
          mode: "cors",
          cache: "no-store",
          redirect: "error",
          credentials: "omit",
          signal: AbortSignal.timeout(timeoutSeconds*1000),
        });
        const ms = Math.round(performance.now() - t0);
        const ct = r.headers.get("content-type") || "";
        const respHeaders = {};
        for (const [k, v] of r.headers.entries()) respHeaders[k] = v;
        const preview = await readPreview(r, ct);
        resData = { url: cleanUrl, method, status: r.status, ms, contentType: ct, headers: respHeaders, ...preview };
      }
      const bytes = new Blob([resData.body || ""]).size;
      const enriched = { ...resData, bytes };
      setReply(enriched);
      setAssertResults(runAssertions(enriched));
      onRecordNetwork?.({ url: cleanUrl.split(/[?#]/)[0], method, status: enriched.status, ms: enriched.ms, source: "API Testing" });

      const histItem = {
        id: crypto.randomUUID(),
        method,
        url: cleanUrl.split(/[?#]/)[0],
        status: enriched.status,
        ms: enriched.ms,
        at: Date.now(),
      };
      const nextHist = [histItem, ...history].slice(0, 25);
      setHistory(nextHist);
      persist(STORE_HIST, nextHist);
    } catch (err) {
      setError(err.message || "Request failed.");
    } finally {
      setBusy(false);
    }
  }

  function saveToCollection() {
    const item = {
      id: crypto.randomUUID(),
      name: saveName.trim() || `${method} ${url.slice(0, 40)}`,
      method,
      url,
      params,
      headers: headers.filter(h => !/authorization|cookie|key|secret|token/i.test(h.key)),
      bodyType,
      bodyText,
      assertions,
    };
    const next = [item, ...collections].slice(0, 40);
    setCollections(next);
    persist(STORE_COL, next);
    setSaveName("");
  }

  function loadItem(item) {
    resetRequest();
    setMethod(item.method || "GET");
    setUrl(item.url || "");
    if (item.params) setParams(item.params);
    if (item.headers) setHeaders(item.headers);
    if (item.bodyType) setBodyType(item.bodyType);
    if (item.bodyText != null) setBodyText(item.bodyText);
    if (item.assertions) setAssertions(item.assertions);
  }

  const kvEditor = (rows, setRows, keyPlaceholder, valPlaceholder) => (
    <div className="flow" style={{ gap: 6 }}>
      {rows.map((r, i) => (
        <div key={i} className="row gap">
          <input
            type="checkbox"
            style={{ width: 16, flex: "none" }}
            checked={r.enabled !== false}
            onChange={(e) => setRows(rows.map((x, idx) => (idx === i ? { ...x, enabled: e.target.checked } : x)))}
          />
          <input
            placeholder={keyPlaceholder}
            value={r.key}
            onChange={(e) => {
              const next = rows.map((x, idx) => (idx === i ? { ...x, key: e.target.value } : x));
              setRows(next);
            }}
          />
          <input
            placeholder={valPlaceholder}
            value={r.value}
            onChange={(e) => {
              const next = rows.map((x, idx) => (idx === i ? { ...x, value: e.target.value } : x));
              setRows(next);
            }}
          />
          <button
            type="button"
            className="icon"
            onClick={() => setRows(rows.filter((_, idx) => idx !== i))}
            aria-label="Remove row"
          >
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn small secondary"
        style={{ width: "fit-content" }}
        onClick={() => setRows([...rows, { key: "", value: "", enabled: true }])}
      >
        <Plus size={12} /> Add Row
      </button>
    </div>
  );

  return (
    <div className="flow">
      <div className="row spread wrap gap">
        <div>
          <h1>API Testing Workspace</h1>
          <p className="hint" style={{ marginTop: 2 }}>
            {mode === "server" ? "WingOS sends the request from its server. Use this for a hosted API." : "Your browser sends the request directly. The API must allow your browser origin (CORS)."}
          </p>
        </div>
        <div className="modeToggle">
          <button type="button" className={mode === "server" ? "active" : ""} onClick={() => setMode("server")}>
            Send from WingOS
          </button>
          <button type="button" className={mode === "browser" ? "active" : ""} onClick={() => setMode("browser")}>
            Send from my browser
          </button>
        </div>
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="flow">
        {/* Main Request + Response Builder */}
        <div className="flow">
          <section className="surface pad flow">
            <div className="row spread wrap gap"><h3>Source routes · {routes.length}</h3>
            <input type="search" aria-label="Filter routes" placeholder="Method, path or file" value={routeQuery} onChange={e=>setRouteQuery(e.target.value)}/></div>
            <div style={{maxHeight:230,overflow:"auto"}}>
            {!routes.length && <p>Import a folder or repository to list routes. A URL alone cannot reveal every endpoint.</p>}
            {routes.filter(r=>[r.method,r.path,r.file].join(" ").toLowerCase().includes(routeQuery.toLowerCase())).map((r,i) => <button type="button" key={i} className="flatListRow mono" disabled={!METHODS.includes(r.method)} onClick={()=>{setMethod(r.method);setUrl(r.path);resetRequest()}}><b>{r.method}</b> {r.path} <small>{r.file}:{r.line}</small> · Load request</button>)}
            </div>
            {routes.length>0 && <small>Load a route, replace path parameters, then select Send.</small>}
          </section>
          <p className="hint"><b>{method}</b> · {descriptions[method]} Headers describe the request. Body contains the data you send. History excludes query values and bodies.</p>
          <form onSubmit={sendRequest} className="surface pad flow">
            <div className="row gap requestBar">
              <select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="HTTP method">
                {METHODS.map((m) => <option key={m}>{m}</option>)}
              </select>
              <input
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="{{BASE_URL}}/api/health or https://..."
                required
                style={{flex:1,minWidth:0,fontFamily:"monospace",padding:12,borderRadius:9}} aria-label="Request URL"
              />
              <button type="submit" className="btn small" disabled={busy}>
                <Play size={13} /> {busy ? "Sending…" : "Send"}
              </button>
            </div>
            <div className="row spread wrap gap">
              {mode==="browser" && <label>Timeout <select aria-label="Browser timeout" value={timeoutSeconds} onChange={e=>setTimeoutSeconds(Number(e.target.value))}>{[5,15,30,60].map(n=><option value={n} key={n}>{n}s</option>)}</select></label>}
              <span className="mono dim" style={{ fontSize: 10 }}>
                Resolved: {resolvedUrl}
              </span>
              <div className="row gap">
                <input
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="Collection label…"
                  style={{ width: 150, padding: "5px 8px", fontSize: 11 }}
                />
                <button type="button" className="btn small secondary" onClick={saveToCollection}>
                  <Save size={12} /> Save
                </button>
              </div>
            </div>

            <div className="row gap wrap">
              {[
                ["params", `Query Params (${params.filter((p) => p.key).length})`],
                ["headers", `Headers (${headers.filter((h) => h.key).length})`],
                ["auth", "Auth"],
                ["body", "Body"],
                ["assert", `Assertions (${assertions.length})`],
                ["env", `Env Vars (${envVars.length})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={"pillBtn " + (reqTab === id ? "active" : "")}
                  onClick={() => setReqTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {reqTab === "params" && kvEditor(params, setParams, "param", "value")}
            {reqTab === "headers" && kvEditor(headers, setHeaders, "Header-Name", "value")}
            {reqTab === "auth" && (
              <div className="flow">
                <div className="row gap wrap">
                  <KeyRound size={14} className="orange" />
                  <select value={authType} onChange={(e) => setAuthType(e.target.value)} style={{ maxWidth: 160 }}>
                    <option value="none">No Auth</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="basic">Basic (user:pass)</option>
                    <option value="apikey">API Key Header</option>
                  </select>
                  {authType === "apikey" && (
                    <input value={authKeyName} onChange={(e) => setAuthKeyName(e.target.value)} placeholder="Header name" style={{ maxWidth: 160 }} />
                  )}
                  {authType !== "none" && (
                    <input
                      type="password"
                      value={authToken}
                      onChange={(e) => setAuthToken(e.target.value)}
                      placeholder="Value (never saved to history/localStorage)"
                    />
                  )}
                </div>
              </div>
            )}
            {reqTab === "body" && (
              <div className="flow">
                <div className="row gap">
                  {["json", "form", "raw"].map((bt) => (
                    <button key={bt} type="button" className={"pillBtn " + (bodyType === bt ? "active" : "")} onClick={() => setBodyType(bt)}>
                      {bt.toUpperCase()}
                    </button>
                  ))}
                </div>
                <textarea rows={6} className="mono" value={bodyText} onChange={(e) => setBodyText(e.target.value)} />
              </div>
            )}
            {reqTab === "assert" && (
              <div className="flow" style={{ gap: 6 }}>
                {assertions.map((a, idx) => (
                  <div key={a.id} className="row gap">
                    <select
                      value={a.type}
                      style={{ maxWidth: 200 }}
                      onChange={(e) => setAssertions(assertions.map((x, i) => (i === idx ? { ...x, type: e.target.value } : x)))}
                    >
                      <option value="status_equals">Status equals</option>
                      <option value="time_lt">Response time &lt; (ms)</option>
                      <option value="body_contains">Body contains</option>
                      <option value="json_exists">JSON path exists</option>
                    </select>
                    <input
                      value={a.target}
                      placeholder="Expected value / path"
                      onChange={(e) => setAssertions(assertions.map((x, i) => (i === idx ? { ...x, target: e.target.value } : x)))}
                    />
                    <button type="button" className="icon" onClick={() => setAssertions(assertions.filter((_, i) => i !== idx))}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn small secondary"
                  style={{ width: "fit-content" }}
                  onClick={() => setAssertions([...assertions, { id: crypto.randomUUID(), type: "body_contains", target: "" }])}
                >
                  <Plus size={12} /> Add Assertion
                </button>
              </div>
            )}
            {reqTab === "env" && (
              <div className="flow">
                <p className="hint" style={{ margin: 0 }}>Use <code>{"{{VAR_NAME}}"}</code> in URL, params, headers, or body. Variables stay in memory until you leave this project.</p>
                {kvEditor(
                  envVars,
                  setEnvVars,
                  "VAR_NAME",
                  "value",
                )}
              </div>
            )}
          </form>

          {/* Response Viewer */}
          {reply && (
            <div className="surface pad flow">
              <div className="row spread wrap gap">
                <div className="row gap mono">
                  <span className={"statusPill " + (reply.status >= 200 && reply.status < 400 ? "ok" : "bad")}>
                    HTTP {reply.status}
                  </span>
                  <span>{reply.ms} ms</span>
                  <button type="button" className="btn secondary small" onClick={async()=>{try{await navigator.clipboard.writeText(reply.body||"");setCopied("Copied");}catch{setCopied("Copy unavailable");}}}>{copied||"Copy body"}</button>
                  <span className="dim">{reply.omitted ? "Body omitted" : reply.limited ? "Preview truncated at 64 KiB" : reply.bytes + " B"}</span>
                  <span className="dim">{reply.contentType}</span>
                </div>
                <div className="row gap">
                  {[["body", "Preview"], ["headers", "Headers"], ["assertions", `Assertions (${assertResults.filter((a) => a.pass).length}/${assertResults.length})`]].map(([id, label]) => (
                    <button key={id} type="button" className={"pillBtn " + (resTab === id ? "active" : "")} onClick={() => setResTab(id)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {resTab === "body" && (
                <pre className="response" style={{ maxHeight: 360 }}>
                  {(() => {
                    try {
                      return JSON.stringify(JSON.parse(reply.body || ""), null, 2);
                    } catch {
                      return reply.body || "(empty response)";
                    }
                  })()}
                </pre>
              )}
              {resTab === "headers" && (
                <pre className="response">{JSON.stringify(reply.headers || {}, null, 2)}</pre>
              )}
              {resTab === "assertions" && (
                <div className="flow">
                  {assertResults.map((ar, i) => (
                    <div key={i} className="checkRow mono" style={{ fontSize: 12 }}>
                      {ar.pass ? <CheckCircle2 size={14} className="green" /> : <XCircle size={14} className="orange" />}
                      <strong>{ar.label}</strong>
                      <span className="dim">observed: {ar.actual}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}


        </div>
        <section className="surface pad flow">
          <div className="row gap">
            <FolderOpen size={14} className="orange" />
            <strong style={{ fontSize: 12 }}>Collections ({collections.length})</strong>
          </div>
          {collections.length === 0 ? (
            <p className="hint" style={{ fontSize: 11, margin: 0 }}>Save requests to build reusable collections.</p>
          ) : (
            collections.map((c) => (
              <div key={c.id} className="row spread gap">
                <button type="button" className="textLink mono" style={{ fontSize: 11, textAlign: "left" }} onClick={() => loadItem(c)}>
                  <span className="orange">{c.method}</span> {c.name.slice(0, 22)}
                </button>
                <button
                  type="button"
                  className="icon"
                  style={{ padding: 2 }}
                  onClick={() => {
                    const next = collections.filter((x) => x.id !== c.id);
                    setCollections(next);
                    persist(STORE_COL, next);
                  }}
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))
          )}

          <div className="row gap" style={{ paddingTop: 10, borderTop: "1px solid var(--line)" }}>
            <Clock size={14} className="orange" />
            <strong>History ({history.length})</strong>
            <button className="textLink" onClick={()=>{setHistory([]);persist(STORE_HIST,[])}}>Clear</button>
          </div>
          {history.length === 0 ? (
            <p className="hint" style={{ fontSize: 11, margin: 0 }}>Recent HTTP calls appear here.</p>
          ) : (
            history.map((h) => (
              <button
                key={h.id}
                type="button"
                className="histItem mono" title={h.url}
                onClick={() => { setMethod(h.method); setUrl(h.url); resetRequest(); }}
              >
                <span className={h.status >= 400 || !h.status ? "orange" : "green"}>{h.status || "ERR"}</span>{" "}
                <strong>{h.method}</strong>{" "}
                <span className="dim">{h.url.replace(/^https?:\/\//, "").slice(0, 36)}</span><br/><small>{new Date(h.at).toLocaleString()} · {h.ms} ms</small>
              </button>
            ))
          )}
        </section>

      </div>
    </div>
  );
}
