"use client";
import { importTemplates, exportTemplates } from "./collections.mjs";
import { responseFacts } from "./diagnostics.mjs";
import LocalCapture from "./LocalCapture";
import { sendOnce } from "./transport.mjs";
import { useEffect, useRef, useMemo, useState } from "react";
import {
  Play,
  ArrowDown,
  ArrowUp,
  Pencil,
  Replace,
  Info,
  Settings2,
  ChevronDown,
  X,
  PanelLeft,
  Loader2,
  AlertCircle,
  Plus,
  Trash2,
  Save,
  CheckCircle2,
  Clock,
  FolderOpen,
  KeyRound,
  Eye,
  EyeOff,
  Upload,
  Download,
  Send,
} from "lucide-react";

import { apiTarget } from "../../lib/inspect.mjs";

import { createPortal } from "react-dom";
import { METHODS, endpoints, bodyTypes, pathKeys, fillPath, parseChecks } from "./model.mjs";
import Response, { Code } from "./Response";
import Explorer from "./Explorer";
import "./workspace.css";

const methodIcons = {
  GET: ArrowDown,
  POST: ArrowUp,
  PUT: Replace,
  PATCH: Pencil,
  DELETE: Trash2,
  HEAD: Info,
  OPTIONS: Settings2,
};
const descriptions = {
  GET: "Retrieve data",
  POST: "Submit data or create a record.",
  PUT: "Replace an existing record.",
  PATCH: "Update selected fields.",
  DELETE: "Remove a resource. Check the address before sending.",
  HEAD: "Read response headers only.",
  OPTIONS: "Ask which operations the server supports.",
};

const help = {
  params:
    "Add filters to the URL. For example, page = 2 requests the second page. Fill any route parameters here.",
  auth: "Identify yourself to an API. Choose Bearer for an access token, Basic for username:password, or API key for a named header. Leave public requests on None.",
  headers: "Send request metadata. Accept tells the server which format you want, for example application/json.",
  body: "Enter the data to submit. POST can create a record and PATCH can update fields. GET and HEAD send no body.",
  assert:
    "Choose what must be true after Send. For example, a successful create might return 201. No checks run by default.",
  scripts:
    "Reuse checks as text. Only the listed instructions run, so a collection cannot execute arbitrary code.",
  env: "Use BASE_URL to switch servers without rewriting saved requests.",
  settings: "Timeout limits how long to wait. Redirects point a request at a different address.",
};
function loadJson(key, fallback, legacyId) {
  try {
    let raw = localStorage.getItem(key);
    // Only migrate stored requests for a server-issued project owned by this session.
    if (raw === null && /^[a-f0-9-]{36}$/i.test(legacyId || "")) {
      const old = key.split(":")[0] + ":" + legacyId;
      raw = localStorage.getItem(old);
      if (raw && Array.isArray(JSON.parse(raw))) {
        localStorage.setItem(key, raw);
        localStorage.removeItem(old);
      }
    }
    const parsed = raw && JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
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
  const [tabs, setTabs] = useState([1]);
  const [active, setActive] = useState(1);
  const [labels, setLabels] = useState({});
  const [collections, setCollections] = useState(() =>
    loadJson("wingos_api_collections_v2:" + props.projectId, [], props.legacyId),
  );
  const historyKey = "wingos_api_history_v2:" + props.projectId;
  const [history, setHistory] = useState(() => loadJson(historyKey, [], props.legacyId));
  useEffect(() => {
    try {
      localStorage.setItem(historyKey, JSON.stringify(history));
    } catch {}
  }, [history, historyKey]);
  const [host, setHost] = useState(null);
  const id = useRef(1);
  useEffect(() => setHost(document.getElementById("labHeader")), []);
  const toolbar = (
    <div className="labSessions">
      {tabs.map((n) => (
        <div key={n} className={active === n ? "selected" : ""}>
          <button onClick={() => setActive(n)} title={labels[n]}>
            {labels[n] || "New request"}
          </button>
          {tabs.length > 1 && (
            <button
              aria-label="Close request"
              onClick={() => {
                const next = tabs.filter((t) => t !== n);
                setTabs(next);
                if (active === n) setActive(next.at(-1));
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>
      ))}
      <button
        title="New request"
        disabled={tabs.length >= 6}
        onClick={() => {
          const n = ++id.current;
          setTabs([...tabs, n]);
          setActive(n);
        }}
      >
        <Plus size={15} />
      </button>
    </div>
  );
  return (
    <div className="labRoot">
      {host && createPortal(toolbar, host)}
      {tabs.map((n) => (
        <div className="labSession" key={n} hidden={active !== n}>
          <RequestWorkspace
            {...props}
            collections={collections}
            setCollections={setCollections}
            history={history}
            setHistory={setHistory}
            onLabel={(label) => setLabels((prev) => ({ ...prev, [n]: label }))}
          />
        </div>
      ))}
    </div>
  );
}

function RequestWorkspace({
  renderReview,
  projectUrl = "",
  projectId,
  coverage,
  onRecordNetwork,
  files = [],
  routes = [],
  traffic = [],
  readFile,
  collections,
  setCollections,
  history,
  setHistory,
  onLabel,
}) {
  const [filesOpen, setFilesOpen] = useState(() => typeof window === "undefined" || window.innerWidth > 760);
  useEffect(() => {
    const screen = matchMedia("(max-width:760px)");
    function sync() {
      if (screen.matches) setFilesOpen(false);
    }
    screen.addEventListener("change", sync);
    return () => screen.removeEventListener("change", sync);
  }, []);
  const [pane, setPane] = useState("APIs");
  const [file, setFile] = useState(null);
  const [reading, setReading] = useState(false);
  const [notice, setNotice] = useState("");
  const [showSave, setShowSave] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const sourceApis = useMemo(() => endpoints(routes, [], [], [], projectUrl, true), [routes, projectUrl]);
  const apis = useMemo(
    () => endpoints(routes, traffic, history, collections, projectUrl),
    [routes, traffic, history, collections, projectUrl],
  );
  function notify(message, failed = false) {
    setError(failed ? message : "");
    setNotice(failed ? "" : message);
  }
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  async function openFile(entry) {
    if (reading) return;
    setReading(true);
    setError("");
    try {
      const text = await readFile(entry);
      if (typeof text !== "string" || text.includes("\0")) throw Error("Text preview unavailable.");
      const ext = entry.path.split(".").pop().toLowerCase();
      setFile({
        path: entry.path,
        text,
        format:
          { mjs: "JavaScript", js: "JavaScript", jsx: "JavaScript", md: "Markdown", yml: "YAML" }[ext] || ext,
      });
      if (window.innerWidth <= 760) setFilesOpen(false);
    } catch (e) {
      notify(e.message, true);
    } finally {
      setReading(false);
    }
  }
  const [methodOpen, setMethodOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const current = useRef(null);

  useEffect(() => () => current.current?.abort(), []);
  const [timeoutSeconds, setTimeoutSeconds] = useState(15);
  const [followRedirects, setFollowRedirects] = useState(true);

  const STORE_COL = "wingos_api_collections_v2:" + projectId;
  const STORE_HIST = "wingos_api_history_v2:" + projectId;
  const [method, setMethod] = useState("GET");
  const MethodIcon = methodIcons[method] || Send;
  const [url, setUrl] = useState(projectUrl || "");
  const isLocalUrl = (val) =>
    /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(String(val || "").trim());
  const [localPage, setLocalPage] = useState(false);
  const [localFailure, setLocalFailure] = useState(null);
  const [historyQuery, setHistoryQuery] = useState("");
  const [reqTab, setReqTab] = useState("params"); // params | headers | auth | body | assert | env
  useEffect(() => {
    onLabel(method + " " + (url.split(/[?#]/)[0].split("/").filter(Boolean).at(-1) || "Request").slice(0, 26));
  }, [method, url]);

  const [params, setParams] = useState([{ key: "", value: "", enabled: true }]);
  const [headers, setHeaders] = useState([{ key: "Accept", value: "*/*", enabled: true }]);
  const [authType, setAuthType] = useState("none"); // none | bearer | basic | apikey
  const [authToken, setAuthToken] = useState("");
  const [authVisible, setAuthVisible] = useState(false);
  const [authKeyName, setAuthKeyName] = useState("X-Api-Key");
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [histMethodFilter, setHistMethodFilter] = useState("");
  const [bodyType, setBodyType] = useState("json"); // json | form | raw
  const [bodyText, setBodyText] = useState("");
  const [assertions, setAssertions] = useState([]);

  const [envVars, setEnvVars] = useState([]);

  const [pathValues, setPathValues] = useState({});
  const [script, setScript] = useState("");
  const [batch, setBatch] = useState([]);
  const [queue, setQueue] = useState([]);
  const [running, setRunning] = useState(false);
  const keys = pathKeys(url);
  const [saveName, setSaveName] = useState("");

  const [reply, setReply] = useState(null);
  const facts = useMemo(() => responseFacts(reply), [reply]);
  const [assertResults, setAssertResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setEnvVars([{ key: "BASE_URL", value: projectUrl ? projectUrl.replace(/\/+$/, "") : "", enabled: true }]);
  }, [projectUrl]);

  useEffect(() => {
    if (projectUrl) setUrl(projectUrl);
  }, [projectUrl]);

  function resetRequest() {
    setParams([{ key: "", value: "", enabled: true }]);
    setHeaders([]);
    setAuthType("none");
    setAuthToken("");
    setBodyText("");
    setBodyType("json");
    setReply(null);
    setLocalFailure(null);
    setLocalPage(false);
    setError("");
    setAssertResults([]);
  }

  const persist = (k, val) => {
    try {
      localStorage.setItem(k, JSON.stringify(val));
    } catch {
      setError("Device storage is unavailable. Changes are in memory only.");
    }
  };

  const resolvedUrl = useMemo(() => {
    const base = interpolate(fillPath(url, pathValues), envVars);
    try {
      const u = new URL(apiTarget(base, projectUrl));
      for (const p of params) {
        if (p.enabled && p.key.trim())
          u.searchParams.set(interpolate(p.key.trim(), envVars), interpolate(p.value, envVars));
      }
      return u.href;
    } catch {
      return base;
    }
  }, [url, params, envVars, projectUrl, pathValues]);

  const mode = isLocalUrl(resolvedUrl) ? "browser" : "server";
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
    if (
      !["GET", "HEAD"].includes(method) &&
      bodyText &&
      !Object.keys(h).some((k) => k.toLowerCase() === "content-type")
    ) {
      h["Content-Type"] = bodyTypes[bodyType] || "text/plain";
    }
    return h;
  }

  function runAssertions(res, checks) {
    let parsedJson = null;
    try {
      parsedJson = JSON.parse(res.body || "");
    } catch {}
    return checks.map((a) => {
      if (a.type === "status_equals") {
        const expected = Number(a.target);
        const pass = res.status === expected;
        const isRedirect = res.status >= 300 && res.status < 400;
        return {
          name: "HTTP Status Validation",
          category: "Status",
          label: `Status === ${expected}`,
          expected: `HTTP ${expected}`,
          actual: `HTTP ${res.status}`,
          pass,
          reason: pass
            ? ""
            : isRedirect
              ? `The request returned a redirect (HTTP ${res.status})${res.redirect?.resolvedLocation ? ` to ${res.redirect.resolvedLocation}` : ""} instead of HTTP ${expected}.`
              : `Expected HTTP ${expected}, but the server returned HTTP ${res.status}.`,
        };
      }
      if (a.type === "time_lt") {
        const max = Number(a.target);
        const pass = typeof res.ms === "number" && res.ms < max;
        return {
          name: "Response Time Validation",
          category: "Performance",
          label: `Response time < ${max} ms`,
          expected: `< ${max} ms`,
          actual: typeof res.ms === "number" ? `${res.ms} ms` : "Unmeasured",
          pass,
          reason: pass ? "" : `Response took ${res.ms} ms, exceeding the ${max} ms threshold.`,
        };
      }
      if (res.limited || res.omitted) {
        return {
          name: a.type === "body_contains" ? "Body Content Validation" : "JSON Field Validation",
          category: "Content",
          label: a.type,
          expected: a.target || "Value",
          actual: "Incomplete body",
          pass: false,
          reason: "Response body was truncated or encoded, so this check could not be verified completely.",
        };
      }
      if (!a.target.trim()) {
        return {
          name: a.type === "body_contains" ? "Body Content Validation" : "JSON Field Validation",
          category: "Configuration",
          label: a.type,
          expected: "Configured target value",
          actual: "Empty",
          pass: false,
          reason: "Enter an expected value or JSON path for this assertion.",
        };
      }
      if (a.type === "body_contains") {
        const pass = String(res.body || "").includes(a.target);
        return {
          name: "Body Content Validation",
          category: "Content",
          label: `Body contains "${a.target}"`,
          expected: `Contains "${a.target}"`,
          actual: pass ? "Found in response" : "Not found",
          pass,
          reason: pass ? "" : `The response body does not contain "${a.target}".`,
        };
      }
      if (a.type === "json_exists") {
        const isHtml = /text\/html/i.test(res.contentType || "") || /^\s*<!doctype html/i.test(res.body || "");
        const v = parsedJson ? evalPath(parsedJson, a.target) : undefined;
        const pass = v !== undefined;
        return {
          name: "JSON Response Validation",
          category: "Schema",
          label: `JSON path "${a.target}" exists`,
          expected: `Valid JSON containing "${a.target}"`,
          actual: !parsedJson
            ? isHtml
              ? "HTML response"
              : "Non-JSON response"
            : pass
              ? String(v).slice(0, 60)
              : "Path missing",
          pass,
          reason: pass
            ? ""
            : !parsedJson
              ? `The server returned ${isHtml ? "HTML" : "non-JSON content"} instead of valid JSON.`
              : `Path "${a.target}" was not found in the JSON response.`,
        };
      }
      return {
        name: a.type,
        category: "Check",
        label: a.type,
        expected: a.target,
        actual: "n/a",
        pass: false,
        reason: "Unsupported check type.",
      };
    });
  }

  async function sendRequest(e) {
    e.preventDefault();
    if (busy || current.current) return;
    const controller = new AbortController();
    current.current = controller;
    setFile(null);
    setError("");
    setNotice("");
    setBusy(true);
    setReply(null);
    setLocalFailure(null);
    setLocalPage(false);
    setAssertResults([]);
    let attempted;
    try {
      const checks = [...assertions, ...parseChecks(script)];
      if (pathKeys(fillPath(url, pathValues)).length) {
        setExpanded(true);
        setReqTab("params");
        throw Error("Enter a value for each path parameter.");
      }
      if (url.includes("{{BASE_URL}}") && !envVars.some((v) => v.key === "BASE_URL" && v.enabled && v.value)) {
        setExpanded(true);
        setReqTab("env");
        throw Error("Set BASE_URL to the address of your API.");
      }
      if (/\{\{/.test(interpolate(url, envVars))) throw Error("Replace unresolved variables before sending.");
      const cleanUrl = apiTarget(resolvedUrl, projectUrl);
      const reqHeaders = buildHeaders();

      const sendBody =
        !["GET", "HEAD"].includes(method) && bodyText.trim() ? interpolate(bodyText, envVars) : undefined;
      if (sendBody && bodyType === "json") {
        try {
          JSON.parse(sendBody);
        } catch {
          throw Error("Invalid JSON. Check the request body.");
        }
      }
      const sendMode = isLocalUrl(cleanUrl) ? "browser" : "server";
      attempted = cleanUrl.split(/[?#]/)[0];
      const resData = await sendOnce(
        { url: cleanUrl, method, headers: reqHeaders, body: sendBody, followRedirects },
        sendMode,
        controller.signal,
        timeoutSeconds,
      );
      const bytes = resData.bytes ?? new Blob([resData.body || ""]).size;
      const enriched = { ...resData, bytes, requestId: crypto.randomUUID() };
      setReply(enriched);
      setExpanded(false);
      notify(method + " · HTTP " + enriched.status + " · " + enriched.ms + " ms", enriched.status >= 400);
      setAssertResults(runAssertions(enriched, checks));
      onRecordNetwork?.({
        url: cleanUrl.split(/[?#]/)[0],
        method,
        status: enriched.status,
        ms: enriched.ms,
        mimeType: enriched.contentType,
        bytes: enriched.omitted || enriched.limited ? null : bytes,
        source: "API Testing",
      });

      const histItem = {
        id: crypto.randomUUID(),
        method,
        url: cleanUrl.split(/[?#]/)[0],
        status: enriched.status,
        ms: enriched.ms,
        transport: sendMode,
        bytes: enriched.limited || enriched.omitted ? null : bytes,
        at: Date.now(),
      };
      setHistory((prev) => [histItem, ...prev].slice(0, 25));
    } catch (err) {
      const blocked = attempted && mode === "browser" && err instanceof TypeError && !controller.signal.aborted;
      const reason = controller.signal.aborted
        ? "Cancelled"
        : err.name === "TimeoutError"
          ? "Timed out"
          : blocked
            ? "Browser blocked or unreachable"
            : "Request failed";
      if (attempted) {
        const row = {
          id: crypto.randomUUID(),
          url: attempted,
          method,
          transport: mode,
          ms: null,
          status: 0,
          reason,
          at: Date.now(),
        };
        setHistory((prev) => [row, ...prev].slice(0, 25));
        if (!controller.signal.aborted) onRecordNetwork?.(row);
      }
      if (blocked) setLocalFailure({ method, url: attempted });
      setError(
        blocked
          ? "No readable response. Check the local server, browser permissions, redirects and CORS."
          : controller.signal.aborted || err.name === "TimeoutError"
            ? reason
            : err.message || reason,
      );
    } finally {
      current.current = null;
      setBusy(false);
    }
  }

  async function runSaved() {
    if (current.current || !queue.length) return;
    const controller = new AbortController();
    current.current = controller;
    setRunning(true);
    setBatch([]);
    notify("");
    try {
      const base = envVars.find((v) => v.key === "BASE_URL" && v.enabled)?.value || projectUrl;
      if (!base) throw Error("Set BASE_URL first.");
      const origin = new URL(apiTarget(base)).origin;
      const tasks = collections
        .filter((c) => queue.includes(c.id))
        .map((c) => {
          const address = interpolate(c.url, envVars);
          if (pathKeys(address).length || address.includes("{{") || !["GET", "HEAD"].includes(c.method))
            throw Error("Select complete GET or HEAD requests.");
          const target = new URL(apiTarget(address, base));
          if (target.origin !== origin) throw Error("Run requests from one BASE_URL origin at a time.");
          for (const row of c.params || [])
            if (row.enabled && row.key) target.searchParams.set(row.key, interpolate(row.value, envVars));
          return { ...c, url: target.href, checks: [...(c.assertions || []), ...parseChecks(c.script || "")] };
        });
      let failed = 0;
      for (const task of tasks) {
        controller.signal.throwIfAborted();
        const { url, method } = task;

        const headers = Object.fromEntries(
          (task.headers || [])
            .filter((h) => h.enabled && h.key)
            .map((h) => [h.key, interpolate(h.value, envVars)]),
        );
        const runMode = isLocalUrl(url) ? "browser" : "server";
        let result;
        try {
          result = await sendOnce(
            { url, method, headers, followRedirects },
            runMode,
            controller.signal,
            timeoutSeconds,
          );
        } catch (error) {
          const failure = {
            id: crypto.randomUUID(),
            url: url.split(/[?#]/)[0],
            method,
            transport: runMode,
            ms: null,
            status: 0,
            reason: controller.signal.aborted ? "Cancelled" : "Collection request failed",
            at: Date.now(),
          };
          setHistory((prev) => [failure, ...prev].slice(0, 25));
          setBatch((prev) => [...prev, { ...failure, pass: false, name: task.name }]);
          if (!controller.signal.aborted) onRecordNetwork?.(failure);
          throw error;
        }
        const pass = result.status < 400 && runAssertions(result, task.checks).every((r) => r.pass);
        if (!pass) failed++;
        const row = {
          id: crypto.randomUUID(),
          url: url.split(/[?#]/)[0],
          method,
          status: result.status,
          ms: result.ms,
          transport: runMode,
          bytes: result.limited || result.omitted ? null : result.bytes,
          at: Date.now(),
        };
        setHistory((prev) => [row, ...prev].slice(0, 25));
        setBatch((prev) => [...prev, { ...row, pass, name: task.name }]);
        onRecordNetwork?.({ ...row, mimeType: result.contentType });
        if (result.status === 429) throw Error("Rate limited. Collection stopped.");
      }
      notify(tasks.length - failed + " of " + tasks.length + " saved checks passed", !!failed);
    } catch (e) {
      notify(controller.signal.aborted ? "Collection stopped." : e.message, true);
    } finally {
      current.current = null;
      setRunning(false);
    }
  }

  async function importFile(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw Error("Choose a collection under 1 MiB.");
      const items = importTemplates(JSON.parse(await file.text()));
      if (items.length + collections.length > 40)
        throw Error("Only 40 saved requests fit. Remove some saved requests first.");
      const next = [...items, ...collections];
      setCollections(next);
      persist(STORE_COL, next);
      notify("Imported " + items.length + " request(s)");
    } catch (e) {
      setError(e.message);
    }
  }

  function exportFile() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(exportTemplates(collections), null, 2)], { type: "application/json" }),
    );
    link.download = "WingOS.postman_collection.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function saveToCollection() {
    if (!url.trim()) return;
    if (collections.length >= 40) {
      setError("Collection full. Remove a saved request first.");
      return;
    }
    if (
      url.includes("@") ||
      /[?&](?:token|password|secret|api[_-]?key|access_token)=/i.test(url) ||
      /["']?(?:password|token|secret|api[_-]?key|access_token)["']?\s*[:=]/i.test(bodyText)
    ) {
      setError("Remove credentials from URLs and bodies before saving. Use the Auth tab.");
      return;
    }
    const item = {
      id: crypto.randomUUID(),
      name: saveName.trim() || `${method} ${url.slice(0, 40)}`,
      method,
      url,
      params: params.filter((p) => !/password|token|secret|auth|key/i.test(p.key)),
      headers: headers.filter((h) => !/authorization|cookie|key|secret|token/i.test(h.key)),
      bodyType,
      bodyText,
      script,
      assertions,
    };
    const next = [item, ...collections].slice(0, 40);
    setCollections(next);
    persist(STORE_COL, next);
    setSaveName("");
    setShowSave(false);
    setPane("Saved");
    setNotice("Request saved");
  }

  function loadItem(item) {
    if (busy || running) return;
    resetRequest();
    setFile(null);
    setNotice("");
    setExpanded(false);
    if (window.innerWidth <= 760) setFilesOpen(false);
    setMethod(item.method || "GET");
    setUrl(item.url || "");
    setPathValues({});
    setScript(item.script || "");
    if (pathKeys(item.url || "").length) {
      setExpanded(true);
      setReqTab("params");
    } else if (item.url?.includes("{{BASE_URL}}") && !projectUrl) {
      setExpanded(true);
      setReqTab("env");
    }
    if (item.params) setParams(item.params);
    if (item.headers) setHeaders(item.headers);
    if (item.bodyType) setBodyType(item.bodyType);
    if (item.bodyText != null) setBodyText(item.bodyText);
    setAssertions(item.assertions || []);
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
    <div className={"labDesk" + (filesOpen ? " withFiles" : "")}>
      {filesOpen && (
        <Explorer
          sourceApis={sourceApis}
          coverage={coverage}
          {...{ files, apis, openFile, busy, pane, setPane, running }}
          load={loadItem}
        >
          {pane === "Saved" && (
            <>
              <div className="row spread gap">
                <span className="row gap">
                  <FolderOpen size={14} className="orange" />
                  <strong style={{ fontSize: 12 }}>Collections ({collections.length})</strong>
                </span>
              </div>
              <div className="labCollectionBtns">
                <label className="btn small secondary labColBtn">
                  <Upload size={12} /> Import
                  <input type="file" accept=".json" hidden onChange={importFile} />
                </label>
                <button
                  className="btn small secondary labColBtn"
                  disabled={!collections.length}
                  onClick={exportFile}
                >
                  <Download size={12} /> Export
                </button>
              </div>
              <small>Saved in this browser. Review exported JSON before sharing.</small>
              {!!collections.length && (
                <>
                  <small>
                    Runner · select up to 10 GET or HEAD requests from the same BASE_URL. Uses the current
                    transport without Auth.
                  </small>
                  <div className="row gap">
                    {running ? (
                      <button className="btn small" onClick={() => current.current?.abort()}>
                        Stop
                      </button>
                    ) : (
                      <button className="btn small" disabled={busy || !queue.length} onClick={runSaved}>
                        Run selected ({queue.length})
                      </button>
                    )}
                  </div>
                  {batch.map((item) => (
                    <small key={item.id}>
                      <b className={item.pass ? "labGood" : "labBad"}>{item.status}</b> {item.name} · {item.ms} ms
                    </small>
                  ))}
                </>
              )}
              {collections.length === 0 ? (
                <p className="hint" style={{ fontSize: 11, margin: 0 }}>
                  Save requests to build reusable collections.
                </p>
              ) : (
                collections.map((c) => (
                  <div key={c.id} className="row spread gap">
                    {["GET", "HEAD"].includes(c.method) && (
                      <input
                        type="checkbox"
                        style={{ width: 15 }}
                        aria-label={"Include " + c.name}
                        checked={queue.includes(c.id)}
                        disabled={running || (!queue.includes(c.id) && queue.length >= 10)}
                        onChange={(e) =>
                          setQueue(e.target.checked ? [...queue, c.id] : queue.filter((id) => id !== c.id))
                        }
                      />
                    )}
                    <button
                      type="button"
                      className="textLink mono"
                      style={{ fontSize: 11, textAlign: "left" }}
                      onClick={() => loadItem(c)}
                    >
                      <span className="orange">{c.method}</span> {c.name.slice(0, 22)}
                    </button>
                    <button
                      type="button"
                      className="icon"
                      style={{ padding: 2 }}
                      onClick={() => {
                        setQueue(queue.filter((id) => id !== c.id));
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
            </>
          )}
          {pane === "History" &&
            (() => {
              const todayStr = new Date().toDateString();
              const yest = new Date();
              yest.setDate(yest.getDate() - 1);
              const yestStr = yest.toDateString();
              const filteredHist = history.filter(
                (h) =>
                  (!histMethodFilter || h.method === histMethodFilter) &&
                  [h.url, h.status, h.reason, h.transport, h.method]
                    .join(" ")
                    .toLowerCase()
                    .includes(historyQuery.toLowerCase()),
              );
              const groups = [
                ["Today", filteredHist.filter((h) => new Date(h.at).toDateString() === todayStr)],
                ["Yesterday", filteredHist.filter((h) => new Date(h.at).toDateString() === yestStr)],
                [
                  "Earlier",
                  filteredHist.filter((h) => {
                    const d = new Date(h.at).toDateString();
                    return d !== todayStr && d !== yestStr;
                  }),
                ],
              ].filter(([, list]) => list.length > 0);
              return (
                <>
                  <div className="row spread gap" style={{ paddingTop: 6 }}>
                    <span className="row gap">
                      <Clock size={14} className="orange" />
                      <strong>History ({history.length})</strong>
                    </span>
                    {history.length > 0 && (
                      <button
                        type="button"
                        className="textLink"
                        style={{ fontSize: 11 }}
                        onClick={() => setClearConfirmOpen(true)}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {history.length > 0 && (
                    <div className="labHistFilters">
                      {["", ...METHODS].map((m) => (
                        <button
                          key={m || "ALL"}
                          type="button"
                          aria-pressed={histMethodFilter === m}
                          onClick={() => setHistMethodFilter(m)}
                        >
                          {m || "All"}
                        </button>
                      ))}
                    </div>
                  )}
                  {!!history.length && (
                    <input
                      aria-label="Filter history"
                      placeholder="Search path, status or transport"
                      value={historyQuery}
                      onChange={(e) => setHistoryQuery(e.target.value)}
                    />
                  )}
                  {filteredHist.length === 0 ? (
                    <p className="hint" style={{ fontSize: 11, margin: 0 }}>
                      {history.length ? "No matching history entries." : "Recent HTTP calls appear here."}
                    </p>
                  ) : (
                    groups.map(([label, items]) => (
                      <div key={label} className="labHistGroup">
                        <div className="labHistGroupLabel">{label}</div>
                        {items.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            className="histItem mono"
                            title={h.url}
                            disabled={busy}
                            onClick={() => loadItem(h)}
                          >
                            <span className="labHistRow">
                              <b data-method={h.method}>{h.method}</b>
                              <span
                                className={
                                  h.status >= 400 || !h.status ? "labBad" : h.status >= 300 ? "labWarn" : "labGood"
                                }
                              >
                                {h.status || "ERR"}
                              </span>
                              <small>{h.ms != null ? `${h.ms} ms` : "—"}</small>
                            </span>
                            <small>
                              {[h.transport, h.reason, h.bytes != null ? h.bytes + " B" : ""]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            <span className="labHistUrl">{h.url.replace(/^https?:\/\//, "")}</span>
                            <small className="dim">
                              {new Date(h.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </small>
                          </button>
                        ))}
                      </div>
                    ))
                  )}
                </>
              );
            })()}
        </Explorer>
      )}
      <div className="labMain">
        <div className="labTools labTitle">
          <button
            disabled={running}
            title="Toggle explorer"
            aria-pressed={filesOpen}
            onClick={() => setFilesOpen(!filesOpen)}
          >
            <PanelLeft size={15} />
          </button>
          <strong>{file ? file.path : "API Testing"}</strong>
          <span className="labSpacer" />
          {file ? (
            <button onClick={() => setFile(null)}>
              <X size={14} />
              Back to request
            </button>
          ) : (
            <>
              <span
                className="labAutoChip"
                title={
                  mode === "browser"
                    ? "Localhost URLs are sent directly from your browser."
                    : "Public URLs are routed automatically through the WingOS server proxy."
                }
              >
                {mode === "browser" ? "Auto · Local" : "Auto · Cloud"}
              </span>
              <button onClick={() => setShowSave(!showSave)} aria-pressed={showSave}>
                <Save size={14} />
                Save
              </button>
            </>
          )}
        </div>
        {file ? (
          <div className="labViewport">
            <Code text={file.text} format={file.format} />
          </div>
        ) : (
          <>
            {showSave && (
              <div className="labTools">
                <input value={saveName} placeholder="Request name" onChange={(e) => setSaveName(e.target.value)} />
                <button disabled={!url} onClick={saveToCollection}>
                  Save to collection
                </button>
                <small>Stored on this device. Keep secrets in Auth.</small>
              </div>
            )}
            <form onSubmit={sendRequest}>
              <div className="labRequest">
                <div
                  className="methodPicker"
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) setMethodOpen(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setMethodOpen(false);
                  }}
                >
                  <button
                    type="button"
                    aria-expanded={methodOpen}
                    title={descriptions[method]}
                    className="btn secondary"
                    onClick={() => setMethodOpen(!methodOpen)}
                  >
                    <MethodIcon size={13} />
                    <b data-method={method}>{method}</b> <ChevronDown size={12} />
                  </button>
                  {methodOpen && (
                    <div>
                      {METHODS.map((m) => (
                        <button
                          type="button"
                          key={m}
                          aria-pressed={m === method}
                          onClick={() => {
                            setMethod(m);
                            setMethodOpen(false);
                          }}
                        >
                          <b data-method={m}>{m}</b>
                          {descriptions[m]}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div
                  className="labUrlWrap"
                  onBlur={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget)) setSuggestOpen(false);
                  }}
                >
                  <input
                    value={url}
                    onFocus={() => setSuggestOpen(true)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setSuggestOpen(false);
                    }}
                    onChange={(e) => {
                      setPathValues({});
                      setUrl(e.target.value);
                      setLocalFailure(null);
                      setLocalPage(false);
                      setSuggestOpen(true);
                    }}
                    placeholder={projectUrl ? `Enter path or route on ${projectUrl}` : "Enter a URL or project path, e.g. /api/users"}
                    required
                    style={{ width: "100%", minWidth: 0, fontFamily: "inherit", padding: "6px 10px", borderRadius: 5 }}
                    aria-label="Request URL"
                  />
                  {suggestOpen && (() => {
                    const q = url.trim().toLowerCase();
                    const pool = sourceApis.length ? sourceApis : apis;
                    const matches = pool
                      .filter((a) => !q || q === projectUrl.toLowerCase() || (a.method + " " + a.url).toLowerCase().includes(q))
                      .slice(0, 10);
                    if (!matches.length) return null;
                    return (
                      <div className="labRouteSuggest wingAiNoScroll" role="listbox" aria-label="Detected project routes">
                        <div className="labRouteSuggestHead">
                          <span>Detected project routes ({pool.length})</span>
                          <small>{sourceApis.length ? "From source code" : "Same-origin traffic"}</small>
                        </div>
                        {matches.map((a) => (
                          <button
                            key={a.method + a.url}
                            type="button"
                            className="labRouteSuggestRow"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setMethod(a.method || "GET");
                              setUrl(a.url);
                              setPathValues({});
                              setSuggestOpen(false);
                            }}
                          >
                            <b data-method={a.method}>{a.method}</b>
                            <span className="labRouteSuggestUrl">{a.url}</span>
                            <small>{String(a.source || "").split("/").pop()}</small>
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
                {busy ? (
                  <button
                    key="cancel"
                    type="button"
                    className="btn secondary"
                    onClick={(event) => {
                      event.preventDefault();
                      current.current?.abort();
                    }}
                  >
                    Cancel
                  </button>
                ) : (
                  <button key="submit" disabled={running} type="submit" className="btn small">
                    <Play size={13} /> Send
                  </button>
                )}
              </div>
              <div className="labTabs">
                {[
                  ["params", "Params", keys.length + params.filter((p) => p.key && p.enabled).length],
                  ["auth", "Authorization", authType === "none" ? 0 : 1],
                  ["headers", "Headers", headers.filter((h) => h.key && h.enabled).length],
                  ["body", "Body", bodyText ? 1 : 0],
                  ["assert", "Tests", assertions.length],
                  ["scripts", "Scripts", script ? 1 : 0],
                  ["env", "Variables", envVars.length],
                  ["settings", "Settings", 0],
                ].map(([id, label, count]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={expanded && reqTab === id}
                    onClick={() => {
                      setExpanded(reqTab !== id || !expanded);
                      setReqTab(id);
                    }}
                  >
                    {label}
                    {!!count && <small>{count}</small>}
                  </button>
                ))}
              </div>
              {expanded && (
                <div className="labEditor">
                  <p className="labHelp">{help[reqTab]}</p>
                  {reqTab === "settings" && (
                    <div className="labSettingsGrid">
                      <div className="labSettingRow">
                        <div>
                          <strong>Request Timeout</strong>
                          <small>Maximum time to wait for a response before aborting.</small>
                        </div>
                        <select
                          disabled={mode === "server"}
                          value={mode === "server" ? 15 : timeoutSeconds}
                          onChange={(e) => setTimeoutSeconds(Number(e.target.value))}
                        >
                          {[5, 15, 30, 60].map((n) => (
                            <option value={n} key={n}>
                              {n}s
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="labSettingRow">
                        <div>
                          <strong>Automatic Routing</strong>
                          <small>
                            Localhost requests run directly from your browser; hosted HTTPS requests route via
                            WingOS automatically.
                          </small>
                        </div>
                        <span className="labSettingPill">
                          {mode === "server" ? "Auto · Cloud" : "Auto · Local"}
                        </span>
                      </div>
                      <div className="labSettingRow">
                        <div>
                          <strong>Follow Redirects</strong>
                          <small>
                            {mode === "browser"
                              ? "Local requests stop at redirects. Enter the final URL directly."
                              : "Follow up to five redirects for supported requests."}
                          </small>
                        </div>
                        <label className="labToggleCheck">
                          <input
                            type="checkbox"
                            disabled={mode === "browser"}
                            checked={mode === "server" && followRedirects}
                            onChange={(e) => setFollowRedirects(e.target.checked)}
                          />
                          <span>{mode === "server" && followRedirects ? "On" : "Off"}</span>
                        </label>
                      </div>
                      <div className="labSettingRow">
                        <div>
                          <strong>Response Preview Limit</strong>
                          <small>Responses are streamed safely up to 64 KiB per request.</small>
                        </div>
                        <span className="labSettingPill">64 KiB</span>
                      </div>
                    </div>
                  )}
                  {reqTab === "scripts" && (
                    <div className="flow">
                      <small>
                        Response checks · one instruction per line. These checks run locally after Send. JavaScript
                        is disabled.
                      </small>
                      <textarea
                        rows={4}
                        aria-label="Response checks"
                        maxLength={3000}
                        placeholder={"status 200\nms_below 1500\nexists data.0.id\ncontains success"}
                        value={script}
                        onChange={(e) => setScript(e.target.value)}
                      />
                    </div>
                  )}
                  {reqTab === "params" &&
                    keys.map((key) => (
                      <label className="row gap" key={key}>
                        {key}
                        <input
                          aria-label={"Path " + key}
                          value={Object.hasOwn(pathValues, key) ? pathValues[key] : ""}
                          placeholder="Path value"
                          onChange={(e) => setPathValues({ ...pathValues, [key]: e.target.value })}
                        />
                      </label>
                    ))}
                  {reqTab === "params" && kvEditor(params, setParams, "param", "value")}
                  {reqTab === "headers" && kvEditor(headers, setHeaders, "Header-Name", "value")}
                  {reqTab === "auth" && (
                    <div className="flow">
                      <div className="row gap wrap">
                        <KeyRound size={14} className="orange" />
                        <select
                          value={authType}
                          onChange={(e) => setAuthType(e.target.value)}
                          style={{ maxWidth: 160 }}
                        >
                          <option value="none">No Auth</option>
                          <option value="bearer">Bearer Token</option>
                          <option value="basic">Basic (user:pass)</option>
                          <option value="apikey">API Key Header</option>
                        </select>
                        {authType === "apikey" && (
                          <input
                            value={authKeyName}
                            onChange={(e) => setAuthKeyName(e.target.value)}
                            placeholder="Header name"
                            style={{ maxWidth: 160 }}
                          />
                        )}
                        {authType !== "none" && (
                          <div className="labSecretField">
                            <input
                              type={authVisible ? "text" : "password"}
                              value={authToken}
                              onChange={(e) => setAuthToken(e.target.value)}
                              placeholder="Credential value (never saved to history or storage)"
                            />
                            <button
                              type="button"
                              className="icon"
                              aria-label={authVisible ? "Hide credential" : "Show credential"}
                              title={authVisible ? "Hide credential" : "Show credential"}
                              onClick={() => setAuthVisible((v) => !v)}
                            >
                              {authVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {reqTab === "body" && (
                    <div className="flow">
                      <div className="row gap wrap">
                        {Object.keys(bodyTypes).map((bt) => (
                          <button
                            key={bt}
                            type="button"
                            className={"pillBtn " + (bodyType === bt ? "active" : "")}
                            onClick={() => setBodyType(bt)}
                          >
                            {bt.toUpperCase()}
                          </button>
                        ))}
                      </div>
                      <textarea
                        aria-label="Request body"
                        rows={6}
                        className="mono"
                        value={bodyText}
                        onChange={(e) => setBodyText(e.target.value)}
                      />
                    </div>
                  )}
                  {reqTab === "assert" && (
                    <div className="flow" style={{ gap: 6 }}>
                      {assertions.map((a, idx) => (
                        <div key={a.id} className="row gap">
                          <select
                            value={a.type}
                            style={{ maxWidth: 200 }}
                            onChange={(e) =>
                              setAssertions(
                                assertions.map((x, i) => (i === idx ? { ...x, type: e.target.value } : x)),
                              )
                            }
                          >
                            <option value="status_equals">Status equals</option>
                            <option value="time_lt">Response time &lt; (ms)</option>
                            <option value="body_contains">Body contains</option>
                            <option value="json_exists">JSON path exists</option>
                          </select>
                          <input
                            value={a.target}
                            placeholder="Expected value / path"
                            onChange={(e) =>
                              setAssertions(
                                assertions.map((x, i) => (i === idx ? { ...x, target: e.target.value } : x)),
                              )
                            }
                          />
                          <button
                            type="button"
                            className="icon"
                            onClick={() => setAssertions(assertions.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="btn small secondary"
                        style={{ width: "fit-content" }}
                        onClick={() =>
                          setAssertions([
                            ...assertions,
                            { id: crypto.randomUUID(), type: "body_contains", target: "" },
                          ])
                        }
                      >
                        <Plus size={12} /> Add Assertion
                      </button>
                    </div>
                  )}
                  {reqTab === "env" && (
                    <div className="flow">
                      <p className="hint" style={{ margin: 0 }}>
                        Use <code>{"{{VAR_NAME}}"}</code> in URL, params, headers, or body. Variables stay in
                        memory until you leave this project.
                      </p>
                      {kvEditor(envVars, setEnvVars, "VAR_NAME", "value")}
                    </div>
                  )}
                </div>
              )}
            </form>
            {reply ? (
              <div style={{display:"contents"}}>
              {reply.status>=400&&<details className="labSummary" open><summary>{reply.method} · HTTP {reply.status} · {reply.ms} ms</summary>
              <p>{{400:"Check required parameters and body format.",401:"Authentication required. Check the configured scheme and expiry.",403:"Access denied. Check account permissions and policy.",404:"Check the base URL, path and deployed version.",405:"Check the HTTP method.",422:"Review input validation errors.",429:"Rate limited. Check Retry-After before retrying."}[reply.status]||(reply.status>=500?"Check server logs using the request ID.":"Inspect the response for details.")}</p></details>}
              <Response reply={reply} history={history} results={assertResults} notify={notify} /></div>
            ) : localFailure ? (
              <div className="labSummary" role="status">
                <h3>Browser could not read the local response</h3>
                {localFailure.method === "GET" && (
                  <LocalCapture
                    url={localFailure.url}
                    onResult={(r) => {
                      setReply(r);
                      setError("");
                      setLocalFailure(null);
                      setExpanded(false);
                    }}
                  />
                )}
                <p>
                  Even HTTP 200 can be hidden by CORS. Check that the local server is running, use the final URL
                  and allow local network access if your browser asks.
                </p>
                <p>
                  If DevTools reports a missing CORS header, allow <strong>{location.origin}</strong> on the local
                  test route. For Express with the cors package, before your routes:
                </p>
                <pre>
                  {'const allowWing = cors({ origin: "' +
                    location.origin +
                    '" })\napp.options("/", allowWing)\napp.get("/", allowWing, homeHandler)'}
                </pre>
                <p>
                  Replace / and homeHandler with your own route and handler. Allow OPTIONS, the method and
                  requested headers for preflight. Keep authentication enabled.
                </p>
                {localFailure.method === "GET" && (
                  <>
                    <button className="btn small secondary" onClick={() => setLocalPage(!localPage)}>
                      {localPage ? "Hide page" : "Preview local page"}
                    </button>
                    {" · "}
                    <a href={localFailure.url} target="_blank" rel="noreferrer">
                      Open page without query parameters ↗
                    </a>
                    {localPage && (
                      <>
                        <p>
                          Separate GET without custom headers or query. The browser may prevent embedding. This
                          view cannot read response data.
                        </p>
                        <iframe
                          sandbox="allow-scripts"
                          title="Local page"
                          referrerPolicy="no-referrer"
                          style={{ width: "100%", height: "42vh", background: "white", border: 0 }}
                          src={localFailure.url}
                        />
                      </>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="labBlank">
                {busy ? (
                  <>
                    <Loader2 size={24} className="spin orange" />
                    <strong>Sending {method} request…</strong>
                    <span>Press Cancel above to stop waiting for a response.</span>
                  </>
                ) : (
                  <>
                    <span className="labBlankIcon" aria-hidden="true">
                      <Send size={20} />
                    </span>
                    <strong>Ready to inspect your API</strong>
                    <span>
                      Select an endpoint or enter a request URL, then send a request to view its response, headers,
                      test results, and visualizations.
                    </span>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {clearConfirmOpen && (
        <div className="labConfirmBackdrop" role="dialog" aria-modal="true" aria-label="Clear request history">
          <div className="labConfirmCard">
            <h3>Clear request history?</h3>
            <p>
              This will remove the saved request history for the current project. Saved collections will not be
              affected.
            </p>
            <div className="labConfirmActions">
              <button type="button" className="btn small secondary" onClick={() => setClearConfirmOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn small labDangerBtn"
                onClick={() => {
                  setHistory([]);
                  persist(STORE_HIST, []);
                  setClearConfirmOpen(false);
                  notify("Request history cleared");
                }}
              >
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}

      {renderReview?.({
        method: reply?.method || method, status: reply?.status, ms: reply?.ms, bytes: reply?.bytes,
        ...facts, localReadFailed: !!localFailure, checks: assertResults.length,
        failed: assertResults.filter(a=>!a.pass).slice(0,4).map(a=>a.name.slice(0,60))
      })}
      {(busy || running || reading || error || notice) && (
        <div
          role={error ? "alert" : "status"}
          className={
            "wingToast " +
            (error ? "auditWarning" : busy || running || reading ? "" : "auditSuccess")
          }
        >
          {busy || running || reading ? (
            <Loader2 className="spin" size={16} />
          ) : error ? (
            <AlertCircle size={16} />
          ) : (
            <CheckCircle2 size={16} />
          )}
          <span>
            {running
              ? "Running collection · " + batch.length + "/" + queue.length
              : reading
                ? "Opening file…"
                : busy
                  ? "Sending " + method + "…"
                    : error || notice}
          </span>
          {!(reading || running || busy) && (
            <button title="Dismiss" onClick={() => notify("")}>
              <X size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
