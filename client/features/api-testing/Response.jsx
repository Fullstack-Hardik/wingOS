"use client";
import { createElement, useMemo, useState } from "react";
import { parseFragment } from "parse5";
import { marked } from "marked";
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
import { Copy, Download, WrapText, Search, ChartNoAxesCombined, Eye } from "lucide-react";
import { detectFormat, rowsFor, bytesText } from "./model.mjs";

for (const [name, lang] of Object.entries({ json, xml, javascript, markdown, yaml: yamlLang }))
  hljs.registerLanguage(name, lang);
const formats = ["JSON", "BSON", "XML", "HTML", "YAML", "JavaScript", "Markdown", "Raw", "Hex", "Base64"];
const allowed = new Set(
  "p h1 h2 h3 h4 h5 h6 ul ol li table tr tbody thead th td blockquote pre code strong em del b i u br hr div span sub sup".split(
    " ",
  ),
);
function documentPreview(html) {
  // Parse outside the browser DOM. Only create inert React elements with no supplied attributes.
  let remaining = 3500;
  function render(nodes, depth) {
    if (depth > 30 || remaining <= 0) return null;
    return nodes.map((node, i) => {
      if (--remaining < 0) return null;
      if (node.nodeName === "#text") return node.value;
      if (["script", "style", "iframe", "object", "svg", "template", "noscript"].includes(node.tagName))
        return null;
      if (!node.childNodes) return null;
      if (["br", "hr"].includes(node.tagName)) return createElement(node.tagName, { key: i });
      const children = render(node.childNodes, depth + 1);
      return allowed.has(node.tagName) ? createElement(node.tagName, { key: i }, children) : children;
    });
  }
  const content = render(parseFragment(html).childNodes, 0);
  return (
    <article className="labDocument">
      {content}
      {remaining <= 0 && <p>Preview shortened</p>}
    </article>
  );
}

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
      const data = JSON.parse(body);
      return { text: JSON.stringify(data, null, 2), data };
    }
    if (format === "YAML") return { text: body, data: yaml(body, { maxAliasCount: 0, schema: "core" }) };
    if (format === "XML") return { text: body, data: xmlRecords(body) };
    return { text: body };
  } catch (e) {
    return { text: body, error: format + " · " + e.message.slice(0, 145) };
  }
}

export function Code({ text, format, wrap = false, query = "" }) {
  const language = { HTML: "xml", BSON: "json" }[format] || format.toLowerCase();
  const lines = useMemo(() => {
    const color = hljs.getLanguage(language) && text.length <= 65536;
    return text
      .split("\n")
      .map((value, i) => ({ value, i }))
      .filter((l) => !query || l.value.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 2000)
      .map((l) => ({
        ...l,
        html:
          color && l.value.length < 4096
            ? hljs.highlight(l.value, { language, ignoreIllegals: true }).value
            : null,
      }));
  }, [text, language, query]);
  return (
    <div className={"labCode" + (wrap ? " wrapped" : "")}>
      {!lines.length && <p>No matching lines</p>}
      {lines.map((l) => (
        <div key={l.i}>
          <span>{l.i + 1}</span>
          {l.html === null ? <code>{l.value}</code> : <code dangerouslySetInnerHTML={{ __html: l.html }} />}
        </div>
      ))}
      {lines.length === 2000 && <small>First 2,000 matching lines. Use Copy for the full preview.</small>}
    </div>
  );
}

function Visual({ data, history, view, query }) {
  const { rows, keys, numeric, total } = useMemo(() => rowsFor(data ?? []), [data]);
  const [column, setColumn] = useState("");
  const [label, setLabel] = useState("");
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(0);
  const field = numeric.includes(column) ? column : numeric[0];
  const filtered = rows.filter((row) => !query || JSON.stringify(row).toLowerCase().includes(query.toLowerCase()));
  if (sort)
    filtered.sort(
      (a, b) =>
        sort.dir *
        String(a[sort.key] ?? "").localeCompare(String(b[sort.key] ?? ""), undefined, { numeric: true }),
    );
  if (view === "Table") {
    const index = Math.min(page, Math.max(0, Math.ceil(filtered.length / 50) - 1));
    if (!keys.length) return <p>Use a JSON array, YAML records or XML elements to view rows.</p>;
    return (
      <>
        <div className="labTools">
          <small>
            {filtered.length} matches · {total} records · up to 500 rows and 50 fields
          </small>
          <button disabled={!index} onClick={() => setPage(index - 1)}>
            Previous
          </button>
          <small>{index + 1}</small>
          <button disabled={(index + 1) * 50 >= filtered.length} onClick={() => setPage(index + 1)}>
            Next
          </button>
        </div>
        <table>
          <thead>
            <tr>
              {keys.map((k) => (
                <th key={k}>
                  <button onClick={() => setSort({ key: k, dir: sort?.key === k ? -sort.dir : 1 })}>
                    {k} {sort?.key === k ? (sort.dir === 1 ? "↑" : "↓") : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.slice(index * 50, index * 50 + 50).map((r, i) => (
              <tr key={i}>
                {keys.map((k) => (
                  <td key={k}>
                    {Object.hasOwn(r, k) ? (typeof r[k] === "string" ? r[k] : JSON.stringify(r[k])) : "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </>
    );
  }
  const timing = view === "Latency";
  const points = timing
    ? history
        .slice()
        .reverse()
        .map((h, i) => ({ x: String(i + 1), y: h.ms }))
    : filtered
        .slice(0, 150)
        .map((r, i) => ({
          x: label ? String(r[label] ?? "").slice(0, 36) : String(i + 1),
          y: Number.isFinite(r[field]) ? r[field] : null,
        }));
  const bar = view === "Bar graph",
    Chart = bar ? BarChart : LineChart;
  if (!points.some((p) => Number.isFinite(p.y)))
    return <p>No numeric values to plot. Try Latency for recorded request times.</p>;
  return (
    <>
      <div className="labTools">
        {timing ? (
          <small>Response time in ms · project history, oldest first</small>
        ) : (
          <>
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
            <small>{points.length} rows · missing values stay blank</small>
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

function Preview({ format, text, data }) {
  try {
    if (format === "Markdown") return documentPreview(marked.parse(text, { async: false }));
    if (format === "HTML") return documentPreview(text);
    if (data != null) return <Visual data={data} view="Table" />;
    return <Code format={format} text={text} wrap />;
  } catch {
    return <p>Unable to render preview. Select Raw to inspect the response.</p>;
  }
}

export default function Response({ reply, results, history, notify }) {
  const initial = reply.encoding === "base64" && !reply.raw ? "Hex" : detectFormat(reply.contentType, reply.body);
  const [format, setFormat] = useState(initial);
  const [view, setView] = useState("Body");
  const [wrap, setWrap] = useState(false);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(false);
  const { text, data, error } = useMemo(() => present(reply, format), [reply, format]);
  const visual = ["Table", "Line chart", "Bar graph", "Latency"].includes(view);
  const header = view === "Headers";
  const displayed = header ? JSON.stringify(reply.headers, null, 2) : text;
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([displayed], { type: "text/plain" }));
    link.download = "response-" + format.toLowerCase() + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <section className="labResult">
      <div className="labTabs">
        {["Body", "Headers", "Tests"].map((t) => (
          <button
            key={t}
            aria-pressed={t === view || (t === "Body" && (visual || view === "Preview"))}
            onClick={() => setView(t)}
          >
            {t}
            {t === "Tests" ? " " + results.filter((a) => a.pass).length + "/" + results.length : ""}
          </button>
        ))}
        <div className="labStats">
          <b className={reply.status >= 400 ? "labBad" : "labGood"}>HTTP {reply.status}</b>
          <span>{reply.ms} ms</span>
          <span>{reply.omitted ? "Omitted" : reply.bytes + " B"}</span>
        </div>
      </div>
      {view !== "Tests" && (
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
              <label>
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
        {view === "Tests" ? (
          results.length ? (
            results.map((r, i) => (
              <p key={i}>
                <b className={r.pass ? "labGood" : "labBad"}>{r.pass ? "PASS" : "FAIL"}</b> {r.label} · {r.actual}
              </p>
            ))
          ) : (
            <p>No assertions configured.</p>
          )
        ) : visual ? (
          <Visual key={format} data={data} history={history} view={view} query={query} />
        ) : !displayed ? (
          <p>{reply.omitted ? "Encoded body unavailable." : "Empty response body"}</p>
        ) : view === "Preview" ? (
          <Preview format={format} text={text} data={data} />
        ) : (
          <Code text={displayed} format={header ? "JSON" : format} wrap={wrap} query={query} />
        )}
      </div>
    </section>
  );
}
