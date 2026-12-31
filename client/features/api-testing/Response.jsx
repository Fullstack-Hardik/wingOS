"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  flexRender,
} from "@tanstack/react-table";
import SafeMarkdown from "./SafeMarkdown";
import { inspectHtml, nextCheck } from "./diagnostics.mjs";
import { parse as yaml } from "yaml";
import hljs from "highlight.js/lib/core";
import json from "highlight.js/lib/languages/json";
import xml from "highlight.js/lib/languages/xml";
import javascript from "highlight.js/lib/languages/javascript";
import markdown from "highlight.js/lib/languages/markdown";
import yamlLang from "highlight.js/lib/languages/yaml";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import {
  Copy,
  Download,
  WrapText,
  Search,
  ChartNoAxesCombined,
  Eye,
  Monitor,
  Tablet,
  Smartphone,
  ExternalLink,
  ArrowRightLeft,
  Table2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock3,
  Database,
  Activity,
  ImageOff,
  FileCode2,
  Heading1,
} from "lucide-react";
import { detectFormat, rowsFor, arraySources, bytesText } from "./model.mjs";

for (const [name, lang] of Object.entries({ json, xml, javascript, markdown, yaml: yamlLang }))
  hljs.registerLanguage(name, lang);
const formats = ["JSON", "BSON", "XML", "HTML", "YAML", "JavaScript", "Markdown", "Raw", "Hex", "Base64"];
function xmlRecords(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error("XML preview excludes document type and entity declarations.");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("Invalid XML document.");
  const root = doc.documentElement;
  const children = Array.from(root.children);
  const list = children.length && children.every((n) => n.tagName === children[0].tagName) ? children : [root];
  return list.map((n) =>
    Object.fromEntries([
      ...Array.from(n.attributes, (a) => ["@" + a.name, a.value]),
      ...(n.children.length
        ? Array.from(n.children, (c) => [c.tagName, c.textContent])
        : [[n.tagName, n.textContent]]),
    ]),
  );
}

function present(reply, format) {
  const body = reply.body || "";
  const encoded = reply.encoded ?? reply.raw ?? (reply.encoding === "base64" ? body : "");
  try {
    if (format === "Base64" || format === "Hex") return { text: bytesText(encoded, format === "Hex") };
    if (format === "Raw") return { text: reply.raw ?? body };
    if (!body) return { text: "" };
    if (format === "JSON" || format === "BSON") {
      if (/^\s*redirecting\b/i.test(body))
        return {
          text: body,
          error: "Redirect message received. Check the destination and response Content-Type.",
        };
      if (reply.limited)
        return { text: body, error: "Incomplete response. A complete document is needed for parsing." };
      const data = JSON.parse(body);
      return { text: JSON.stringify(data, null, 2), data };
    }
    if (format === "YAML") return { text: body, data: yaml(body, { maxAliasCount: 0, schema: "core" }) };
    if (format === "XML") return { text: body, data: xmlRecords(body) };
    return { text: body };
  } catch (e) {
    if (format === "JSON")
      return {
        text: body,
        error: "This body is not valid JSON. Inspect Raw and check the response Content-Type.",
      };
    return { text: body, error: format + " · " + e.message.slice(0, 145) };
  }
}

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), {
  ssr: false,
  loading: () => <div className="labEmptyState">Loading editor…</div>,
});
import { EditorView } from "@uiw/react-codemirror";
import { json as cmJson } from "@codemirror/lang-json";
import { html as cmHtml } from "@codemirror/lang-html";
import { javascript as cmJs } from "@codemirror/lang-javascript";
import { markdown as cmMd } from "@codemirror/lang-markdown";
import { css as cmCss } from "@codemirror/lang-css";
import { python as cmPy } from "@codemirror/lang-python";

export function Code({ text, format, wrap = true, query = "" }) {
  const f = String(format || "").toLowerCase();
  const displayText = useMemo(() => {
    if (!query) return text;
    return text
      .split("\n")
      .filter((line) => line.toLowerCase().includes(query.toLowerCase()))
      .join("\n");
  }, [text, query]);

  const extensions = useMemo(() => {
    const ext = [];
    if (wrap) ext.push(EditorView.lineWrapping);
    if (f === "json" || f === "bson") ext.push(cmJson());
    else if (f === "html" || f === "xml") ext.push(cmHtml());
    else if (f === "javascript" || f === "js" || f === "ts" || f === "jsx" || f === "mjs")
      ext.push(cmJs({ jsx: true }));
    else if (f === "markdown" || f === "md") ext.push(cmMd());
    else if (f === "css") ext.push(cmCss());
    else if (f === "python" || f === "py") ext.push(cmPy());
    return ext;
  }, [f, wrap]);

  if (!displayText && query) {
    return (
      <div className="labEmptyState">
        <strong>No matching lines</strong>
        <p>No lines matched “{query}”.</p>
      </div>
    );
  }

  // Use CodeMirror for colorful, searchable, line-numbered code display when <= 250 KiB
  if (displayText.length <= 256000) {
    return (
      <div className={"labCodeMirrorWrap " + (wrap ? "is-wrapped" : "")}>
        <CodeMirror
          value={displayText}
          editable={false}
          readOnly
          theme="dark"
          extensions={extensions}
          basicSetup={{
            lineNumbers: true,
            foldGutter: true,
            highlightActiveLine: false,
            searchKeymap: true,
          }}
        />
      </div>
    );
  }

  const language = { HTML: "xml", BSON: "json" }[format] || f;
  const lines = text
    .split("\n")
    .slice(0, 2000)
    .map((value, i) => ({ value, i }));
  return (
    <div className={"labCode" + (wrap ? " wrapped" : "")}>
      {lines.map((l) => (
        <div key={l.i}>
          <span>{l.i + 1}</span>
          <code>{l.value}</code>
        </div>
      ))}
      <small>Large response truncated to 2,000 lines for display ({language}). Use Copy or Download.</small>
    </div>
  );
}

function DataTableView({ rows, keys, query }) {
  const [sorting, setSorting] = useState([]);
  const [globalFilter, setGlobalFilter] = useState(query || "");

  const columns = useMemo(
    () =>
      keys.map((key) => ({
        accessorFn: (row) => (Object.hasOwn(row, key) ? row[key] : undefined),
        id: key,
        header: key,
        cell: (info) => {
          const val = info.getValue();
          if (val === undefined) return <span className="dim">—</span>;
          if (val === null) return <span className="dim">null</span>;
          if (typeof val === "boolean") return <span className={val ? "labGood" : "labBad"}>{String(val)}</span>;
          if (typeof val === "object")
            return <code className="labCellCode">{JSON.stringify(val).slice(0, 120)}</code>;
          return String(val);
        },
      })),
    [keys],
  );

  const table = useReactTable({
    data: rows,
    columns,
    state: {
      sorting,
      globalFilter: query || globalFilter,
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
  });

  if (!keys.length) {
    return (
      <div className="labEmptyState">
        <Table2 size={24} className="dim" />
        <strong>No tabular data available</strong>
        <p>Use a JSON array, YAML records, or XML elements to inspect rows in a table.</p>
      </div>
    );
  }

  return (
    <>
      <div className="labTools">
        <small>
          {table.getFilteredRowModel().rows.length} rows · {keys.length} columns
        </small>
        <span className="labSpacer" />
        <button disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
          Previous
        </button>
        <small>
          Page {table.getState().pagination.pageIndex + 1} / {Math.max(1, table.getPageCount())}
        </small>
        <button disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
          Next
        </button>
      </div>
      <table>
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => (
                <th key={header.id}>
                  <button type="button" onClick={header.column.getToggleSortingHandler()} title="Sort column">
                    {flexRender(header.column.columnDef.header, header.getContext())}{" "}
                    {header.column.getIsSorted() === "asc"
                      ? "↑"
                      : header.column.getIsSorted() === "desc"
                        ? "↓"
                        : ""}
                  </button>
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <tr key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Visual({ data, history, view, query }) {
  const sources = useMemo(() => arraySources(data), [data]);
  const [sourceKey, setSourceKey] = useState("");
  const chosenData = useMemo(() => {
    if (!sources.length) return data ?? [];
    const match = sources.find((s) => s.key === sourceKey) || sources[0];
    return match.list;
  }, [sources, sourceKey, data]);

  const { rows, keys, numeric, total } = useMemo(() => rowsFor(chosenData ?? []), [chosenData]);
  const [column, setColumn] = useState("");
  const [label, setLabel] = useState("");
  const field = numeric.includes(column) ? column : numeric[0];

  const sourceSelector = sources.length > 1 && view !== "Latency" && (
    <label>
      Array{" "}
      <select
        aria-label="Select data array"
        value={sourceKey || sources[0]?.key || ""}
        onChange={(e) => setSourceKey(e.target.value)}
      >
        {sources.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );

  if (view === "Table") {
    return (
      <>
        {sourceSelector && (
          <div className="labTools">
            {sourceSelector}
            <small>{total} total records</small>
          </div>
        )}
        <DataTableView rows={rows} keys={keys} query={query} />
      </>
    );
  }

  const timing = view === "Latency";
  const filtered = rows.filter((row) => !query || JSON.stringify(row).toLowerCase().includes(query.toLowerCase()));
  const points = timing
    ? history
        .filter((h) => Number.isFinite(h.ms))
        .reverse()
        .map((h, i) => ({ x: String(i + 1), y: h.ms }))
    : filtered.slice(0, 150).map((r, i) => ({
        x: label ? String(r[label] ?? "").slice(0, 36) : String(i + 1),
        y: Number.isFinite(r[field]) ? r[field] : null,
      }));
  const bar = view === "Bar graph",
    Chart = bar ? BarChart : LineChart;

  if (!points.some((p) => Number.isFinite(p.y))) {
    return (
      <div className="labEmptyState">
        <ChartNoAxesCombined size={24} className="dim" />
        <strong>No numeric fields to plot</strong>
        <p>
          {timing
            ? "Send multiple requests to inspect response timing trends."
            : "This response does not contain numeric values. Try Table view or Latency."}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="labTools">
        {timing ? (
          <small>Response time in ms · {points.length} project responses · oldest first</small>
        ) : (
          <>
            {sourceSelector}
            <label>
              X{" "}
              <select value={label} aria-label="X axis" onChange={(e) => setLabel(e.target.value)}>
                <option value="">Row</option>
                {keys.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Y{" "}
              <select value={field} aria-label="Y axis" onChange={(e) => setColumn(e.target.value)}>
                {numeric.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <small>{points.length} rows</small>
          </>
        )}
      </div>
      <div className="labChart">
        <ResponsiveContainer width="100%" height="100%">
          <Chart data={points} margin={{ top: 18, right: 28, bottom: 6, left: 0 }}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="x" tick={{ fontSize: 11 }} minTickGap={24} />
            <YAxis width={60} tick={{ fontSize: 11 }} />
            <Tooltip contentStyle={{ background: "var(--tile)", borderColor: "var(--line)" }} />
            {bar ? (
              <Bar dataKey="y" name={field} fill="#e98b51" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            ) : (
              <Line
                name={timing ? "ms" : field}
                dataKey="y"
                type="linear"
                stroke="#45bd9b"
                strokeWidth={2}
                dot={points.length < 40}
                isAnimationActive={false}
              />
            )}
          </Chart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

function formatBytes(n) {
  if (!Number.isFinite(n)) return "Unavailable";
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

function Overview({ reply, format, results, data, error, history }) {
  const html = useMemo(() => (format === "HTML" ? inspectHtml(reply.body, reply.url) : null), [format, reply]);
  const measured = history.filter((h) => Number.isFinite(h.ms));
  const same = reply.capture
    ? []
    : history.filter(
        (h) =>
          h.method === reply.method &&
          h.url === (reply.redirect?.originalUrl || reply.url).split(/[?#]/)[0] &&
          h.reason !== "Cancelled",
      );
  const ok = same.filter((h) => h.status >= 200 && h.status < 300).length;
  const ratePct = same.length >= 2 ? Math.round((ok * 100) / same.length) : null;
  const counts = { ...html, ...reply.capture?.dom };
  const bars = html
    ? [
        ["Images", counts.images || 0, "#38bdf8"],
        ["Scripts", counts.scripts || 0, "#a855f7"],
        ["Styles", counts.styles || 0, "#f59e0b"],
        ["Links", counts.links || 0, "#34d399"],
        ["Forms", counts.forms || 0, "#f97316"],
      ]
    : [];
  const max = Math.max(1, ...bars.map((b) => b[1]));
  const sizeLabel = reply.omitted ? "Unavailable" : formatBytes(reply.bytes);
  const passCount = results.filter((r) => r.pass).length;

  return (
    <div className="labOvBento">
      {/* Compact Header Summary Card */}
      <div className="labOvHero">
        <div className="labOvHeroMeta">
          <span className="labOvEyebrow">
            {reply.capture
              ? "Imported Chromium capture"
              : reply.redirect?.followed
                ? "Final response after redirect"
                : "Response inspection"}
          </span>
          {html?.heading && (
            <span className="labOvH1Chip" title="Primary H1 heading">
              <Heading1 size={12} /> {html.heading}
            </span>
          )}
        </div>
        <h3>{html?.title || `${format} response`}</h3>
        <p>
          {/^\s*redirecting\b/i.test(reply.body || "")
            ? "Redirect message received. Check Location and use the final URL."
            : nextCheck(reply.status)}
        </p>
      </div>

      {/* 4-Column Tinted Bento KPI Grid (matches WingOS Dashboard theme, zero duplicates) */}
      <div className="labOvKpis">
        <div className="tbCard tint-amber labOvCard">
          <div className="tbCardTop">
            <Clock3 size={16} className="tbIcon" />
            <span className="tbBadge">{reply.capture ? "Load" : "Elapsed"}</span>
          </div>
          <div className="tbMetric">
            {reply.ms}
            <small>ms</small>
          </div>
          <div className="tbLabel">{reply.capture ? "Load time" : "Response time"}</div>
        </div>

        <div className="tbCard tint-blue labOvCard">
          <div className="tbCardTop">
            <Database size={16} className="tbIcon" />
            <span className="tbBadge">{format}</span>
          </div>
          <div className="tbMetric">{sizeLabel}</div>
          <div className="tbLabel">{reply.limited && !reply.capture ? "Captured size" : "Payload size"}</div>
        </div>

        <div
          className={
            "tbCard labOvCard " +
            (reply.capture
              ? (reply.capture.errors || 0) > 0
                ? "tint-red"
                : "tint-green"
              : ratePct == null
                ? "tint-violet"
                : ratePct >= 80
                  ? "tint-green"
                  : "tint-copper")
          }
        >
          <div className="tbCardTop">
            <Activity size={16} className="tbIcon" />
            <span className="tbBadge">
              {reply.capture ? `${reply.capture.requests} req` : `${same.length} ${same.length===1?"run":"runs"}`}
            </span>
          </div>
          <div className="tbMetric">
            {reply.capture ? reply.capture.errors : ratePct != null ? `${ratePct}%` : "—"}
          </div>
          <div className="tbLabel">
            {reply.capture ? "Page errors" : "Recent 2xx rate"}
          </div>
        </div>

        {html ? (
          <div
            className={
              "tbCard labOvCard " + ((counts.missingAlt || 0) === 0 ? "tint-green" : "tint-red")
            }
          >
            <div className="tbCardTop">
              <ImageOff size={16} className="tbIcon" />
              <span className="tbBadge">{(counts.missingAlt || 0) === 0 ? "Clean" : "Fix"}</span>
            </div>
            <div className="tbMetric">{counts.missingAlt ?? 0}</div>
            <div className="tbLabel">Missing alt text</div>
          </div>
        ) : (
          <div className="tbCard tint-violet labOvCard">
            <div className="tbCardTop">
              <FileCode2 size={16} className="tbIcon" />
              <span className="tbBadge">Checks</span>
            </div>
            <div className="tbMetric">
              {results.length ? `${passCount}/${results.length}` : "—"}
            </div>
            <div className="tbLabel">
              {format === "JSON" && !error && data != null
                ? Array.isArray(data)
                  ? `${data.length} records`
                  : `${Object.keys(data).length} fields`
                : "Configured tests"}
            </div>
          </div>
        )}
      </div>

      {/* 2-Column Side-by-Side Visualization Grid (zero empty gap, zero duplicate stats) */}
      <div className={"labOvCharts " + (html && measured.length > 1 ? "is-two" : "")}>
        {html && (
          <div className="labOvPanel">
            <div className="labOvPanelHead">
              <strong>{reply.capture ? "Rendered DOM elements" : "Captured HTML elements"}</strong>
              <small>Element counts</small>
            </div>
            <div className="labOvBars">
              {bars.map(([name, n, color]) => (
                <div key={name} className="labOvBarRow">
                  <span className="labOvBarName">{name}</span>
                  <span className="labOvBarTrack">
                    <i style={{ width: `${Math.max(n > 0 ? 4 : 0, (n / max) * 100)}%`, background: color }} />
                  </span>
                  <b>{n}</b>
                </div>
              ))}
            </div>
            {reply.capture?.screenshot && (
              <img
                className="labOvShot"
                alt="Local Chromium screenshot"
                src={"data:image/jpeg;base64," + reply.capture.screenshot}
              />
            )}
          </div>
        )}

        {measured.length > 1 && (
          <div className="labOvPanel">
            <div className="labOvPanelHead">
              <strong>Response time trend</strong>
              <small>{measured.length} project responses (ms)</small>
            </div>
            <div className="labOvTrendChart">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={measured
                    .slice()
                    .reverse()
                    .map((h, i) => ({ x: String(i + 1), y: h.ms }))}
                  margin={{ top: 10, right: 16, bottom: 0, left: 0 }}
                >
                  <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="3 4" />
                  <XAxis dataKey="x" tick={{ fontSize: 10.5, fill: "var(--dim)" }} minTickGap={16} />
                  <YAxis width={46} tick={{ fontSize: 10.5, fill: "var(--dim)" }} />
                  <Tooltip contentStyle={{ background: "var(--tile)", borderColor: "var(--line)", fontSize: 12 }} />
                  <Line
                    name="ms"
                    dataKey="y"
                    type="monotone"
                    stroke="#34d399"
                    strokeWidth={2.2}
                    dot={measured.length < 30}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Preview({ format, text, data, method, url = "" }) {
  const [live, setLive] = useState(false);
  const [viewport, setViewport] = useState("desktop");
  try {
    if (format === "Markdown") return <SafeMarkdown text={text} />;
    if (format === "HTML") {
      const widthMap = { desktop: "100%", tablet: "768px", mobile: "390px" };
      const htmlDoc = inspectHtml(text, url).html;
      return (
        <div className="labPreviewShell">
          <div className="labPreviewBar">
            <span className="dim">
              {live
                ? "Separate page load · if blocked, use Open live"
                : "Response snapshot · scripts and external styles off"}
            </span>
            <div className="labPreviewSizes">
              {method === "GET" && /^https?:/.test(url) && (
                <button
                  type="button"
                  title="Loads a separate GET without custom request headers"
                  onClick={() => setLive(!live)}
                >
                  {live ? "Snapshot" : "Load website"}
                </button>
              )}
              <button
                type="button"
                aria-pressed={viewport === "desktop"}
                title="Desktop viewport"
                onClick={() => setViewport("desktop")}
              >
                <Monitor size={13} />
              </button>
              <button
                type="button"
                aria-pressed={viewport === "tablet"}
                title="Tablet viewport (768px)"
                onClick={() => setViewport("tablet")}
              >
                <Tablet size={13} />
              </button>
              <button
                type="button"
                aria-pressed={viewport === "mobile"}
                title="Mobile viewport (390px)"
                onClick={() => setViewport("mobile")}
              >
                <Smartphone size={13} />
              </button>
              {url && /^https?:\/\//i.test(url) && (
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="labPreviewOpenLink"
                  title="Open live website in a new tab"
                >
                  Open live <ExternalLink size={12} />
                </a>
              )}
            </div>
          </div>
          <div className="labPreviewStage">
            <iframe
              title="Sandboxed HTML preview"
              key={String(live)}
              sandbox={live ? "allow-scripts" : ""}
              referrerPolicy="no-referrer"
              srcDoc={live ? undefined : htmlDoc}
              src={live ? url : undefined}
              className="labPreviewFrame"
              style={{ width: widthMap[viewport] }}
            />
          </div>
        </div>
      );
    }
    if (data != null) return <Visual data={data} view="Table" />;
    return <Code format={format} text={text} wrap />;
  } catch {
    return (
      <div className="labEmptyState">
        <AlertCircle size={24} className="dim" />
        <strong>Preview unavailable</strong>
        <p>Select Raw format to inspect the original response content.</p>
      </div>
    );
  }
}

export default function Response({ reply, results, history, notify }) {
  const initial = /^\s*redirecting\b/i.test(reply.body || "")
    ? "Raw"
    : reply.encoding === "base64" && !reply.raw
      ? "Hex"
      : detectFormat(reply.contentType, reply.body);
  const [format, setFormat] = useState(initial);
  const [view, setView] = useState("Overview");
  const [wrap, setWrap] = useState(true);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(false);
  const [showRedirect, setShowRedirect] = useState(Boolean(reply.redirect));
  const { text, data, error } = useMemo(() => present(reply, format), [reply, format]);
  const visual = ["Table", "Line chart", "Bar graph", "Latency"].includes(view);
  const header = view === "Headers";
  const isPreview = view === "Preview";
  const displayed = header ? JSON.stringify(reply.headers, null, 2) : text;
  const passedCount = results.filter((a) => a.pass).length;
  const headerCount = Object.keys(reply.headers || {}).length;
  const serverName = reply.headers?.server || reply.headers?.["x-powered-by"] || "";
  const formattedSize = reply.omitted
    ? "Omitted"
    : reply.bytes >= 1024
      ? `${(reply.bytes / 1024).toFixed(1)} KB`
      : `${reply.bytes} B`;

  useEffect(() => {
    setShowRedirect(Boolean(reply.redirect));
    if (!reply.redirect?.followed) return;
    const t = setTimeout(() => setShowRedirect(false), 4200);
    return () => clearTimeout(t);
  }, [reply.url, reply.status, reply.redirect]);

  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([displayed], { type: "text/plain" }));
    link.download = "response-" + format.toLowerCase() + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return (
    <section className={"labResult " + (isPreview && format === "HTML" ? "is-preview" : "")}>
      {reply.redirect && showRedirect && (
        <div className={"labRedirectBanner " + (reply.redirect.followed ? "is-followed" : "")} role="status">
          <ArrowRightLeft size={14} />
          <div>
            <strong>
              {reply.redirect.followed
                ? `Followed redirect (${reply.redirect.chain?.map((h) => h.status).join(" → ") || reply.redirect.status} → HTTP ${reply.status})`
                : `Redirect returned (HTTP ${reply.redirect.status})`}
            </strong>
            <span>
              {reply.redirect.followed ? "Final URL: " : "Destination: "}
              <code>{reply.redirect.resolvedLocation || reply.redirect.location || "unknown"}</code>
              {reply.redirect.followed ? "" : " · Enable Follow Redirects in Settings to follow automatically."}
            </span>
          </div>
          <button
            type="button"
            className="labBannerClose"
            aria-label="Dismiss redirect notice"
            onClick={() => setShowRedirect(false)}
          >
            ×
          </button>
        </div>
      )}

      <div className="labTabs labResultTabs">
        {["Overview", "Body", "Headers", "Tests"].map((t) => (
          <button
            key={t}
            aria-pressed={t === view || (t === "Body" && (visual || isPreview))}
            onClick={() => {
              setView(t);
              setSearch(false);
              setQuery("");
              if (t === "Overview") setFormat(initial);
            }}
          >
            {t}
            {t === "Headers" && headerCount > 0 && <small>{headerCount}</small>}
            {t === "Tests" && results.length > 0 && (
              <small className={passedCount === results.length ? "labGood" : "labBad"}>
                {passedCount}/{results.length}
              </small>
            )}
          </button>
        ))}
        <div className="labStats">
          <b className={reply.status >= 400 ? "labBad" : reply.status >= 300 ? "labWarn" : "labGood"}>
            HTTP {reply.status}
          </b>
          <span>{reply.ms} ms</span>
          <span>{formattedSize}</span>
          {!isPreview && reply.contentType && (
            <span className="labStatMime">{reply.contentType.split(";")[0]}</span>
          )}
          {!isPreview && serverName && <span className="labStatMeta">{serverName}</span>}
          {!isPreview && /^https:/i.test(reply.url || "") && <span className="labStatMeta">TLS</span>}
        </div>
      </div>

      {!isPreview && (reply.status >= 300 || results.length > 0 || reply.redirect?.followed) && (
        <div
          className={
            "labOutcomeBar " + (reply.status >= 400 ? "is-err" : reply.status >= 300 ? "is-warn" : "is-ok")
          }
          role="status"
        >
          {reply.status >= 400 ? (
            <XCircle size={14} />
          ) : reply.status >= 300 ? (
            <AlertCircle size={14} />
          ) : (
            <CheckCircle2 size={14} />
          )}
          <span>
            <strong>
              {reply.status >= 500
                ? "Server error"
                : reply.status >= 400
                  ? `${reply.method||"Request"} · Client error`
                  : reply.status >= 300
                    ? reply.status === 304
                      ? "Not modified"
                      : "Redirect response"
                    : "Success"}
            </strong>{" "}
            {results.length > 0 ? ` · ${passedCount}/${results.length} checks passed` : ""}
            {reply.redirect?.followed ? " · Redirect followed automatically" : ""}
          </span>
        </div>
      )}

      {view !== "Overview" && view !== "Tests" && (
        <div className="labTools">
          {!header && (
            <>
              <select
                aria-label="Response format"
                value={format}
                onChange={(e) => {
                  setFormat(e.target.value);
                  setView("Body");
                }}
              >
                {formats.map((f) => (
                  <option key={f} disabled={f === "BSON" && initial !== "BSON"}>
                    {f}
                  </option>
                ))}
              </select>
              <button
                aria-pressed={view === "Preview"}
                onClick={() => setView(view === "Preview" ? "Body" : "Preview")}
              >
                <Eye size={14} />
                Preview
              </button>
              <label className="labVizSelect">
                <ChartNoAxesCombined size={14} />
                <select
                  aria-label="Visualize"
                  value={visual ? view : ""}
                  onChange={(e) => setView(e.target.value || "Body")}
                >
                  <option value="">Visualize</option>
                  {["Table", "Line chart", "Bar graph", "Latency"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <span className="labSpacer" />
          {!visual && view !== "Preview" && (
            <button title="Wrap lines" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>
              <WrapText size={15} />
            </button>
          )}
          {view !== "Preview" && (
            <button
              title="Filter rows or lines"
              onClick={() => {
                setSearch(!search);
                setQuery("");
              }}
            >
              <Search size={15} />
            </button>
          )}
          <button
            title="Copy response"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(displayed);
                notify("Response copied");
              } catch {
                notify("Cannot access clipboard", true);
              }
            }}
          >
            <Copy size={15} />
          </button>
          <button title="Download displayed source" onClick={download}>
            <Download size={15} />
          </button>
        </div>
      )}

      {search && view !== "Preview" && (
        <input
          autoFocus
          type="search"
          placeholder="Filter lines or rows"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {reply.limited && <small>First 64 KiB only · larger response truncated</small>}
      {error && !header && view !== "Tests" && <small className="labBad">{error}</small>}

      <div className="labViewport">
        {view === "Overview" ? (
          <Overview
            reply={reply}
            format={initial}
            results={results}
            data={data}
            error={error}
            history={history}
            open={setView}
          />
        ) : view === "Tests" ? (
          results.length ? (
            <div className="labTestList">
              {results.map((r, i) => (
                <article key={i} className={"labTestCard " + (r.pass ? "is-pass" : "is-fail")}>
                  <div className="labTestHead">
                    <span className="labTestStatus">
                      {r.pass ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                      <b>{r.pass ? "Passed" : "Failed"}</b>
                    </span>
                    <strong>{r.name || r.label}</strong>
                    {r.category && <span className="labTestCat">{r.category}</span>}
                  </div>
                  <div className="labTestMeta">
                    {r.expected && (
                      <span>
                        <small>Expected:</small> {r.expected}
                      </span>
                    )}
                    <span>
                      <small>Actual:</small> {String(r.actual)}
                    </span>
                  </div>
                  {!r.pass && r.reason && <p className="labTestReason">{r.reason}</p>}
                </article>
              ))}
            </div>
          ) : (
            <div className="labEmptyState">
              <CheckCircle2 size={24} className="dim" />
              <strong>No assertions configured</strong>
              <p>Add status, timing, body, or JSON path assertions in the Tests tab.</p>
            </div>
          )
        ) : visual ? (
          <Visual key={format} data={data} history={history} view={view} query={query} />
        ) : !displayed ? (
          <div className="labEmptyState">
            <AlertCircle size={22} className="dim" />
            <strong>{reply.omitted ? "Encoded body unavailable" : "Empty response body"}</strong>
            <p>The server returned HTTP {reply.status} with no previewable body content.</p>
          </div>
        ) : view === "Preview" ? (
          <Preview format={format} text={text} data={data} url={reply.url} method={reply.method} />
        ) : (
          <Code text={displayed} format={header ? "JSON" : format} wrap={wrap} query={query} />
        )}
      </div>
    </section>
  );
}
