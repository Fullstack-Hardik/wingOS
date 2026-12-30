"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  Search,
  Terminal,
  Globe,
  ExternalLink,
  Brain,
  FileText,
  FileDiff as FileDiffIcon,
  FilePen,
  FilePlus2,
  FolderSearch,
  ListChecks,
  Copy,
  CheckCheck,
  Bot,
  Plug,
  Wrench,
} from "lucide-react";

const cx = (...parts) => parts.filter(Boolean).join(" ");

/* ═══════════════ Layout constants (transcript.rs port) ═══════════════ */
const TOOL_GROUP_HEADER_HEIGHT = 26;
const TOOL_TREE_ROW_HEIGHT = 30;
const ACTIVITY_TRUNK_X = 12.5;
const ACTIVITY_BEND_RADIUS = 6;
const ACTIVITY_BRANCH_END_X = 28;
const ACTIVITY_ICON_LEFT = 32;
const ACTIVITY_ICON_SIZE = 15;
const ACTIVITY_GUTTER_WIDTH = 46;
const ACTIVITY_TEXT_GAP = 8;
const OUTPUT_LINE_HEIGHT = 18;
const OUTPUT_DETAIL_MAX_LINES = 24;
const DIFF_DETAIL_MAX_LINES = 600;
const ROW_STAGGER_MS = 55;
const FIRST_ROW_DELAY_MS = 60;
const SHIMMER_DURATION_MS = 3000;

/* ═══════════════ Helpers ═══════════════ */
function singleLine(text) {
  return String(text || "").split(/\s+/).filter(Boolean).join(" ");
}
function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}
function basename(path) {
  return String(path || "").split(/[/\\]/).filter(Boolean).pop() ?? path;
}

function nodeToCall(node) {
  if (!node) return { kind: "tool", name: "Tool" };
  if (node.type === "reasoning") return { kind: "thought", name: "Thought process" };
  if (node.command || node.type === "terminal" || node.type === "command") {
    return { kind: "exec", command: node.command ?? node.primary ?? "" };
  }
  if (node.diffRows) {
    return {
      kind: "patch",
      path: node.diffFile ?? (typeof node.secondary === "string" ? node.secondary : undefined),
    };
  }
  const a = typeof node.args === "object" && node.args ? node.args : {};
  const path = a.path ?? a.file ?? (typeof node.secondary === "string" ? node.secondary : undefined);
  const kindMap = {
    exec: "exec",
    execute_command: "exec",
    run: "exec",
    read: "read",
    read_file: "read",
    write: "write",
    write_file: "write",
    edit: "edit",
    edit_file: "edit",
    patch: "patch",
    apply_patch: "patch",
    search: "search",
    search_web: "search",
    glob: "glob",
    fetch: "fetch",
    webfetch: "fetch",
    web: "web",
    websearch: "web",
    todo: "todo",
    mcp: "mcp",
    agent: "agent",
    task: "agent",
  };
  const kind = node.toolName ? kindMap[node.toolName] ?? "tool" : "tool";
  return { kind, name: node.toolName ?? node.primary ?? node.type, path, ...a };
}

function toolChipContent(call) {
  if (!call) return ["Tool", ""];
  switch (call.kind) {
    case "exec":
      return ["Run", singleLine(call.command ?? "")];
    case "read":
      return ["Read", singleLine(call.path ?? "")];
    case "write":
      return ["Write", singleLine(call.path ?? "")];
    case "edit":
      return ["Edit", singleLine(call.path ?? "")];
    case "patch":
      return ["Patch", singleLine(call.path ?? "workspace")];
    case "search":
      return ["Search", singleLine(call.path ? `${call.pattern ?? ""} in ${call.path}` : call.pattern ?? "")];
    case "glob":
      return ["Glob", singleLine(call.pattern ?? call.path ?? "")];
    case "fetch":
      return ["Fetch", singleLine(call.url ?? call.path ?? "")];
    case "web":
      return ["Web", singleLine(call.query ?? "")];
    case "mcp":
      return ["MCP", singleLine(call.label ?? call.name ?? "")];
    case "agent":
      return ["Agent", singleLine(call.detail ?? call.description ?? "")];
    case "thought":
      return ["Thought process", ""];
    default: {
      const name = String(call.name ?? "Tool");
      if (name === "Agent" || name.startsWith("Agent: ")) {
        return ["Agent", singleLine(name.replace(/^Agent:\s*/, ""))];
      }
      if (name === "Thought process") return ["Thought process", ""];
      return ["Tool", singleLine(name)];
    }
  }
}

function toolGroupSummary(tools) {
  let commands = 0;
  let reads = 0;
  let searches = 0;
  let fetches = 0;
  let failed = 0;
  const edited = [];
  for (const { call, is_error } of tools) {
    if (is_error) failed++;
    switch (call?.kind) {
      case "exec":
        commands++;
        break;
      case "write":
      case "edit":
        if (call.path && !edited.includes(call.path)) edited.push(call.path);
        break;
      case "patch": {
        const p = call.path ?? "patch";
        if (!edited.includes(p)) edited.push(p);
        break;
      }
      case "read":
        reads++;
        break;
      case "search":
      case "glob":
      case "web":
        searches++;
        break;
      case "fetch":
        fetches++;
        break;
      default:
        break;
    }
  }
  const segments = [];
  if (commands > 0) segments.push(`ran ${plural(commands, "command", "commands")}`);
  if (edited.length > 0) segments.push(`edited ${plural(edited.length, "file", "files")}`);
  if (reads > 0) segments.push(`read ${plural(reads, "file", "files")}`);
  if (searches > 0) segments.push(`inspected ${plural(searches, "check", "checks")}`);
  if (fetches > 0) segments.push(`fetched ${plural(fetches, "page", "pages")}`);
  if (failed > 0) segments.push(`${failed} failed`);
  return segments.join(" · ");
}

function railIcon(call, label) {
  const props = { size: 14, className: "aar-icon", "aria-hidden": "true" };
  if (label === "Thought process") return <Brain {...props} />;
  switch (call?.kind) {
    case "exec":
      return <Terminal {...props} />;
    case "read":
      return <FileText {...props} />;
    case "patch":
      return <FileDiffIcon {...props} />;
    case "write":
      return <FilePlus2 {...props} />;
    case "edit":
      return <FilePen {...props} />;
    case "search":
      return <Search {...props} />;
    case "glob":
      return <FolderSearch {...props} />;
    case "fetch":
    case "web":
      return <Globe {...props} />;
    case "todo":
      return <ListChecks {...props} />;
    case "mcp":
      return <Plug {...props} />;
    case "agent":
      return <Bot {...props} />;
    default:
      return <Wrench {...props} />;
  }
}

function ActivityRail({ hasPredecessor, continues, failed }) {
  const branchY = TOOL_TREE_ROW_HEIGHT / 2;
  const bendY = branchY - ACTIVITY_BEND_RADIUS;
  return (
    <svg
      aria-hidden="true"
      width={ACTIVITY_BRANCH_END_X}
      height={TOOL_TREE_ROW_HEIGHT}
      className={cx("aar-rail-svg", failed && "is-failed")}
    >
      <line
        x1={ACTIVITY_TRUNK_X}
        y1={hasPredecessor ? 0 : -10}
        x2={ACTIVITY_TRUNK_X}
        y2={bendY}
        strokeWidth={1}
      />
      <path
        d={`M${ACTIVITY_TRUNK_X} ${bendY} Q${ACTIVITY_TRUNK_X} ${branchY} ${ACTIVITY_TRUNK_X + ACTIVITY_BEND_RADIUS} ${branchY} H${ACTIVITY_BRANCH_END_X}`}
        fill="none"
        strokeWidth={1}
      />
      {continues && (
        <line
          x1={ACTIVITY_TRUNK_X}
          y1={bendY}
          x2={ACTIVITY_TRUNK_X}
          y2="100%"
          strokeWidth={1}
        />
      )}
    </svg>
  );
}

export const DEFAULT_TOOL_REGISTRY = {
  exec: { name: "exec", label: "Run", icon: Terminal },
  execute_command: { name: "execute_command", label: "Run", icon: Terminal },
  read: { name: "read", label: "Read", icon: FileText },
  read_file: { name: "read_file", label: "Read", icon: FileText },
  write: { name: "write", label: "Write", icon: FilePlus2 },
  write_file: { name: "write_file", label: "Write", icon: FilePlus2 },
  edit: { name: "edit", label: "Edit", icon: FilePen },
  edit_file: { name: "edit_file", label: "Edit", icon: FilePen },
  patch: { name: "patch", label: "Patch", icon: FileDiffIcon },
  search: { name: "search", label: "Search", icon: Search },
  search_web: { name: "search_web", label: "Search", icon: Search },
  glob: { name: "glob", label: "Glob", icon: FolderSearch },
  fetch: { name: "fetch", label: "Fetch", icon: Globe },
  web: { name: "web", label: "Web", icon: Globe },
  todo: { name: "todo", label: "Todo", icon: ListChecks },
  mcp: { name: "mcp", label: "MCP", icon: Plug },
  agent: { name: "agent", label: "Agent", icon: Bot },
  task: { name: "task", label: "Agent", icon: Bot },
};

/* ═══════════════ Pixel Dots Loader ═══════════════ */
export function PixelDotsLoader({ className = "" }) {
  const delays = Array.from({ length: 9 }, (_, i) => {
    const r = Math.floor(i / 3);
    const c = i % 3;
    return (c + Math.abs(r - 1)) * 90;
  });
  return (
    <span aria-hidden="true" className={cx("aar-pixel-loader", className)}>
      {delays.map((delay, i) => (
        <span
          key={i}
          className="aar-pixel-dot"
          style={{
            animation: `aar-pixel-on 650ms cubic-bezier(0.23,1,0.32,1) ${delay}ms infinite`,
          }}
        />
      ))}
    </span>
  );
}

/* ═══════════════ Syntax Highlighting ═══════════════ */
const TOKEN_RE =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|#.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(const|let|var|function|return|if|else|for|of|in|while|do|break|continue|new|class|extends|implements|interface|type|enum|import|export|from|as|default|async|await|try|catch|finally|throw|switch|case|typeof|instanceof|void|delete|public|private|protected|readonly|static|get|set|super|this|null|undefined|true|false|fn|struct|impl|pub|use|mut|match|def|self|None|Some|Ok|Err)\b|(\b\d+(?:\.\d+)?\b)|(\b[A-Z][A-Za-z0-9_]*\b)|([a-zA-Z_$][\w$]*(?=\s*\())/gm;

const TOKEN_CLS = {
  1: "aar-tok-comment",
  2: "aar-tok-string",
  3: "aar-tok-keyword",
  4: "aar-tok-number",
  5: "aar-tok-type",
  6: "aar-tok-fn",
};

export function highlightCode(code) {
  const src = String(code || "");
  const out = [];
  let last = 0;
  let m;
  let key = 0;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(src)) !== null) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const group = m.slice(1).findIndex((g) => g !== undefined) + 1;
    out.push(
      <span key={key++} className={TOKEN_CLS[group]}>
        {m[0]}
      </span>
    );
    last = m.index + m[0].length;
    if (m[0].length === 0) TOKEN_RE.lastIndex++;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
}

function MoreLinesRow({ count }) {
  return (
    <div className="aar-more-lines" style={{ height: OUTPUT_LINE_HEIGHT }}>
      … {count} more lines
    </div>
  );
}

function OutputDetail({ lines: raw }) {
  const lines = [...raw];
  while (lines.length && !String(lines[lines.length - 1]).trim()) lines.pop();
  const truncatedBy = Math.max(0, lines.length - OUTPUT_DETAIL_MAX_LINES);
  const shown = lines.slice(0, OUTPUT_DETAIL_MAX_LINES);
  if (!shown.length) return null;
  return (
    <div className="aar-output-detail">
      {shown.map((line, i) => (
        <div
          key={i}
          className="aar-output-line"
          style={{ height: OUTPUT_LINE_HEIGHT, lineHeight: `${OUTPUT_LINE_HEIGHT}px` }}
        >
          {line || "\u00a0"}
        </div>
      ))}
      {truncatedBy > 0 && <MoreLinesRow count={truncatedBy} />}
    </div>
  );
}

export function CodeBlock({ code, lineStart = 1, lang = "", onOpenInEditor = null, className = "" }) {
  const [copied, setCopied] = React.useState(false);
  const text = String(code || "").replace(/\n+$/, "");
  const lines = text.split("\n");
  const displayLang = String(lang || "code").toLowerCase();
  return (
    <div className={cx("aar-code-block", className)}>
      <div className="aar-code-head">
        <span className="aar-code-lang">{displayLang}</span>
        <div className="aar-code-actions">
          {onOpenInEditor && (
            <button
              type="button"
              className="aar-code-action"
              onClick={() => onOpenInEditor(text, displayLang)}
              title="Open code in CodeMirror editor"
            >
              Open in CodeMirror
            </button>
          )}
          <button
            type="button"
            className="aar-code-action"
            aria-label="Copy code"
            onClick={() => {
              navigator.clipboard?.writeText(text).catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1400);
            }}
          >
            {copied ? <CheckCheck size={12} /> : <Copy size={12} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
        </div>
      </div>
      <div className="aar-code-scroll" style={{ lineHeight: `${OUTPUT_LINE_HEIGHT}px` }}>
        {lines.map((line, i) => (
          <div key={i} className="aar-code-row">
            <span className="aar-code-ln">{lineStart + i}</span>
            <pre className="aar-code-pre">{highlightCode(line)}</pre>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TerminalCommand({
  command,
  output,
  exitCode = 0,
  durationMs,
  isRunning = false,
  className = "",
}) {
  const [copied, setCopied] = React.useState(false);
  const lines = String(output || "").split("\n");
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  const truncatedBy = Math.max(0, lines.length - OUTPUT_DETAIL_MAX_LINES);
  return (
    <div className={cx("aar-terminal", className)}>
      <div className="aar-terminal-head">
        <div className="aar-terminal-cmd">
          <Terminal size={13} aria-hidden="true" />
          <span>{command}</span>
        </div>
        <div className="aar-terminal-meta">
          {durationMs !== undefined && <span className="aar-num">{durationMs}ms</span>}
          {isRunning ? (
            <span className="aar-badge aar-badge-run">
              <span className="aar-pulse-dot" />
              running
            </span>
          ) : exitCode === 0 ? (
            <span className="aar-badge aar-badge-ok">exit 0</span>
          ) : (
            <span className="aar-badge aar-badge-err">exit {exitCode}</span>
          )}
          <button
            type="button"
            className="aar-copy-btn"
            aria-label="Copy command"
            onClick={() => {
              navigator.clipboard
                ?.writeText(output ? `$ ${command}\n\n${output}` : `$ ${command}`)
                .catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <CheckCheck size={12} /> : <Copy size={12} />}
          </button>
        </div>
      </div>
      {lines.length > 0 && (
        <div className="aar-terminal-body">
          <pre>
            {lines.slice(0, OUTPUT_DETAIL_MAX_LINES).map((l, i) => (
              <div key={i} style={{ height: OUTPUT_LINE_HEIGHT, lineHeight: `${OUTPUT_LINE_HEIGHT}px` }}>
                {l || "\u00a0"}
              </div>
            ))}
            {truncatedBy > 0 && <MoreLinesRow count={truncatedBy} />}
          </pre>
        </div>
      )}
    </div>
  );
}

export function FileDiff({ file, rows = [], className = "" }) {
  const [copied, setCopied] = React.useState(false);
  const added = rows.filter((r) => r.type === "add").length;
  const removed = rows.filter((r) => r.type === "del").length;
  return (
    <div className={cx("aar-diff", className)}>
      <div className="aar-terminal-head">
        <span className="aar-diff-file">{file}</span>
        <div className="aar-terminal-meta">
          <span className="aar-diff-counts">
            {added > 0 && <span className="aar-add">+{added}</span>}
            {removed > 0 && <span className="aar-del">−{removed}</span>}
          </span>
          <button
            type="button"
            className="aar-copy-btn"
            aria-label="Copy diff"
            onClick={() => {
              navigator.clipboard
                ?.writeText(
                  rows
                    .map((r) => `${r.type === "add" ? "+" : r.type === "del" ? "-" : " "} ${r.text}`)
                    .join("\n")
                )
                .catch(() => {});
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? <CheckCheck size={12} /> : <Copy size={12} />}
          </button>
        </div>
      </div>
      <div className="aar-diff-body" style={{ lineHeight: `${OUTPUT_LINE_HEIGHT}px` }}>
        {rows.slice(0, DIFF_DETAIL_MAX_LINES).map((r, i) =>
          r.type === "hunk" ? (
            <div key={i} className="aar-diff-hunk">
              {r.text}
            </div>
          ) : (
            <div key={i} className={cx("aar-diff-row", r.type === "add" && "is-add", r.type === "del" && "is-del")}>
              <span className="aar-diff-ln">{r.old ?? ""}</span>
              <span className="aar-diff-ln">{r.cur ?? ""}</span>
              <span className="aar-diff-sign">{r.type === "add" ? "+" : r.type === "del" ? "−" : ""}</span>
              <code className="aar-diff-text">{r.text}</code>
            </div>
          )
        )}
        {rows.length > DIFF_DETAIL_MAX_LINES && (
          <div className="aar-diff-hunk">… {rows.length - DIFF_DETAIL_MAX_LINES} more lines</div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════ Markdown Renderer (safe, zero dangerouslySetInnerHTML) ═══════════════ */
const INLINE_RE = /(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*\n]+\*)|(~~[^~]+~~)|(\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;

function renderInline(text, small = false) {
  const src = String(text || "");
  const out = [];
  let last = 0;
  let key = 0;
  let m;
  INLINE_RE.lastIndex = 0;
  while ((m = INLINE_RE.exec(src)) !== null) {
    if (m.index > last) out.push(src.slice(last, m.index));
    const [, code, bold, italic, strike, link] = m;
    if (code) {
      out.push(
        <code key={key++} className={cx("aar-inline-code", small && "is-small")}>
          {code.slice(1, -1)}
        </code>
      );
    } else if (bold) {
      out.push(
        <strong key={key++} className={small ? "aar-strong-sm" : "aar-strong"}>
          {bold.slice(2, -2)}
        </strong>
      );
    } else if (italic) {
      out.push(<em key={key++}>{italic.slice(1, -1)}</em>);
    } else if (strike) {
      out.push(
        <s key={key++} className="aar-strike">
          {strike.slice(2, -2)}
        </s>
      );
    } else if (link) {
      const lm = link.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
      if (lm) {
        out.push(
          <a key={key++} href={lm[2]} target="_blank" rel="noopener noreferrer" className="aar-link">
            {lm[1]}
          </a>
        );
      }
    }
    last = m.index + m[0].length;
    if (m[0].length === 0) INLINE_RE.lastIndex++;
  }
  if (last < src.length) out.push(src.slice(last));
  return out;
}

function parseTable(lines, startIdx) {
  const rows = [];
  let i = startIdx;
  while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
    rows.push(lines[i].trim());
    i++;
  }
  if (rows.length < 2) return null;
  const splitRow = (r) =>
    r
      .slice(1, -1)
      .split("|")
      .map((c) => c.trim());
  const isSep = /^\|?[\s:-]+\|/.test(rows[1]) && rows[1].includes("-");
  if (!isSep) return null;
  return {
    block: {
      kind: "table",
      header: splitRow(rows[0]),
      body: rows.slice(2).map(splitRow),
    },
    nextIdx: i,
  };
}

function parseBlocks(src) {
  const lines = String(src || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let para = [];
  const flush = () => {
    if (para.length) {
      blocks.push({ kind: "p", text: para.join("\n") });
      para = [];
    }
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^```([a-zA-Z0-9_+-]*)\s*$/);
    if (fence) {
      flush();
      const lang = fence[1] || "";
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ kind: "code", text: buf.join("\n"), lang });
      continue;
    }
    const tbl = parseTable(lines, i);
    if (tbl) {
      flush();
      blocks.push(tbl.block);
      i = tbl.nextIdx;
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flush();
      blocks.push({ kind: "h", level: h[1].length, text: h[2] });
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      flush();
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      blocks.push({ kind: "quote", text: buf.join("\n") });
      continue;
    }
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      flush();
      const ordered = Boolean(ol);
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(ordered ? /^\s*\d+[.)]\s+(.*)$/ : /^\s*[-*]\s+(.*)$/);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push({ kind: ordered ? "ol" : "ul", items });
      continue;
    }
    if (line.trim() === "") {
      flush();
      i++;
      continue;
    }
    para.push(line);
    i++;
  }
  flush();
  return blocks;
}

export function Markdown({ text, onOpenInEditor = null, className = "" }) {
  const blocks = React.useMemo(() => parseBlocks(text), [text]);
  return (
    <div className={cx("aar-md", className)}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h":
            return (
              <p key={i} className={cx("aar-md-h", b.level <= 1 ? "h1" : b.level === 2 ? "h2" : "h3")}>
                {renderInline(b.text)}
              </p>
            );
          case "code":
            return <CodeBlock key={i} code={b.text} lang={b.lang} onOpenInEditor={onOpenInEditor} />;
          case "quote":
            return (
              <blockquote key={i} className="aar-md-quote">
                {renderInline(b.text)}
              </blockquote>
            );
          case "table":
            return (
              <div key={i} className="aar-table-wrap">
                <table className="aar-table">
                  <thead>
                    <tr>
                      {b.header.map((h, hi) => (
                        <th key={hi}>{renderInline(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.body.map((row, ri) => (
                      <tr key={ri}>
                        {row.map((cell, ci) => (
                          <td key={ci}>{renderInline(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case "ul":
            return (
              <ul key={i} className="aar-md-list">
                {b.items.map((it, j) => (
                  <li key={j}>
                    <span aria-hidden="true" className="aar-bullet">•</span>
                    <span>{renderInline(it)}</span>
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className="aar-md-list">
                {b.items.map((it, j) => (
                  <li key={j}>
                    <span className="aar-num aar-bullet">{j + 1}.</span>
                    <span>{renderInline(it)}</span>
                  </li>
                ))}
              </ol>
            );
          default:
            return (
              <p key={i} className="aar-md-p">
                {renderInline(b.text)}
              </p>
            );
        }
      })}
    </div>
  );
}

export function StreamingText({
  text = "",
  speed = 16,
  chunkSize = 10,
  onOpenInEditor = null,
  onProgress,
  className = "",
  onComplete,
  ...props
}) {
  const [shown, setShown] = React.useState("");
  const onCompleteRef = React.useRef(onComplete);
  const onProgressRef = React.useRef(onProgress);
  onCompleteRef.current = onComplete;
  onProgressRef.current = onProgress;

  React.useEffect(() => {
    const str = String(text || "");
    if (!str) {
      setShown("");
      onCompleteRef.current?.();
      return undefined;
    }
    let idx = 0;
    let lastTick = 0;
    let rafId = 0;
    const step = (ts) => {
      if (!lastTick || ts - lastTick >= speed) {
        lastTick = ts;
        // Scale chunk cleanly so long answers still finish briskly (~1.2s max)
        const dynamicStep = Math.max(chunkSize, Math.ceil(str.length / 70));
        idx = Math.min(str.length, idx + dynamicStep);
        setShown(str.slice(0, idx));
        onProgressRef.current?.();
        if (idx >= str.length) {
          onCompleteRef.current?.();
          return;
        }
      }
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [text, speed, chunkSize]);

  return (
    <div aria-live="polite" className={cx("aar-stream", className)} {...props}>
      <Markdown text={shown} onOpenInEditor={onOpenInEditor} />
    </div>
  );
}

/* ═══════════════ Tool Chip Row ═══════════════ */
function ToolChipRow({
  first,
  last,
  failed,
  label,
  labelSuffix,
  icon,
  detail,
  fileBadgeName,
  commandPill,
  monoDetail,
  isActive,
  expandable,
  open,
  onToggle,
  body,
  extraTrail,
  index = 0,
  bodyPadLeft = ACTIVITY_GUTTER_WIDTH + ACTIVITY_TEXT_GAP,
}) {
  return (
    <div
      className="aar-chip-row"
      style={{
        animationDelay: `${FIRST_ROW_DELAY_MS + index * ROW_STAGGER_MS}ms`,
      }}
    >
      <ActivityRail hasPredecessor={!first} continues={!last || Boolean(open)} failed={failed} />
      <span
        className={cx("aar-rail-icon", failed && "is-failed")}
        style={{
          left: ACTIVITY_ICON_LEFT,
          top: TOOL_TREE_ROW_HEIGHT / 2 - ACTIVITY_ICON_SIZE / 2,
          width: ACTIVITY_ICON_SIZE,
          height: ACTIVITY_ICON_SIZE,
        }}
      >
        {isActive ? <span aria-hidden="true" className="aar-spinner" /> : icon}
      </span>

      <div className="aar-chip-main" style={{ marginLeft: ACTIVITY_GUTTER_WIDTH + ACTIVITY_TEXT_GAP }}>
        <button
          type="button"
          disabled={!expandable && !onToggle}
          aria-expanded={expandable ? open : undefined}
          onClick={onToggle}
          className={cx("aar-chip-btn", (expandable || onToggle) && "is-clickable")}
          style={{ height: TOOL_TREE_ROW_HEIGHT }}
        >
          <span className={cx("aar-chip-label", failed && "is-failed")}>
            {label}
            {labelSuffix && <span className="aar-chip-suffix">{labelSuffix}</span>}
          </span>
          {fileBadgeName ? (
            <span className="aar-file-badge">
              <span className="aar-file-well">
                <FileText size={12} aria-hidden="true" />
              </span>
              <span className="aar-trunc">{fileBadgeName}</span>
            </span>
          ) : commandPill ? (
            <span className="aar-cmd-pill">
              <span className="aar-trunc">{commandPill}</span>
            </span>
          ) : detail ? (
            <span className={cx("aar-chip-detail aar-trunc", monoDetail && "is-mono")}>
              {detail}
            </span>
          ) : null}
          {extraTrail}
          {expandable && (
            <span className="aar-chip-chev">
              {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </span>
          )}
        </button>
      </div>

      {expandable && (
        <div className={cx("aar-fold", open && "is-open")}>
          <div className="aar-fold-inner">
            <div style={{ paddingLeft: bodyPadLeft }}>{body}</div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════ Nested Reasoning Block ═══════════════ */
export function NestedReasoningBlock({
  sentences = [],
  isActive = false,
  isFinished = true,
  durationSeconds = 0.8,
  onFinished,
  first = true,
  last = false,
}) {
  const [revealed, setRevealed] = React.useState(isFinished ? sentences.length : 0);
  const [manualOpen, setManualOpen] = React.useState(false);
  const onFinishedRef = React.useRef(onFinished);
  onFinishedRef.current = onFinished;

  React.useEffect(() => {
    if (!isActive || isFinished) return undefined;
    let cumulative = 0;
    const timers = [];
    sentences.forEach((_, idx) => {
      cumulative += 260;
      timers.push(setTimeout(() => setRevealed(idx + 1), cumulative));
    });
    timers.push(setTimeout(() => onFinishedRef.current?.(), cumulative + 220));
    return () => timers.forEach(clearTimeout);
  }, [isActive, isFinished, sentences]);

  const open = isFinished ? manualOpen : true;
  const count = isFinished ? sentences.length : revealed;

  return (
    <ToolChipRow
      first={first}
      last={last}
      failed={false}
      label="Thought process"
      labelSuffix={<span className="aar-sec-badge">{Number(durationSeconds || 0).toFixed(1)}s</span>}
      icon={<Brain size={14} className="aar-icon" aria-hidden="true" />}
      isActive={isActive}
      expandable
      open={open}
      onToggle={() => isFinished && setManualOpen((v) => !v)}
      bodyPadLeft={ACTIVITY_ICON_LEFT + ACTIVITY_ICON_SIZE}
      body={
        <div className="aar-thought-body">
          {sentences.slice(0, count).map((line, i) => (
            <p key={i} className="aar-thought-line">
              {renderInline(line, true)}
            </p>
          ))}
        </div>
      }
    />
  );
}

/* ═══════════════ Trace Pill Row ═══════════════ */
function TracePillRow({ node, isActive, toolRegistry = DEFAULT_TOOL_REGISTRY, first, last, index }) {
  const [open, setOpen] = React.useState(false);
  const def = node.toolName ? toolRegistry[node.toolName] : undefined;
  const call = nodeToCall(node);
  const [label, chipDetail] = toolChipContent(call);
  const isCmd = Boolean(node.command || node.type === "terminal" || node.type === "command");
  const failed = node.status === "failed" || (node.exitCode !== undefined && node.exitCode > 0);
  const filePath =
    call.kind === "read" || call.kind === "write" || call.kind === "edit" || call.kind === "patch"
      ? call.path
      : undefined;
  const detailText =
    node.secondary ?? (isCmd ? undefined : chipDetail || (typeof node.args === "string" ? node.args : undefined));
  const commandPill = isCmd && node.command ? singleLine(String(node.command).split("\n")[0] ?? "") : undefined;
  const custom = node.renderContent
    ? node.renderContent()
    : def?.renderCustomContent
      ? def.renderCustomContent({ args: node.args, result: node.result, node })
      : null;

  const hasBody = Boolean(
    custom ||
      (isCmd && (node.command || node.output)) ||
      node.diffRows ||
      node.code ||
      node.codeSnippet ||
      node.details?.length ||
      node.sources?.length
  );

  const icon =
    def?.icon && typeof def.icon === "function"
      ? React.createElement(def.icon, { size: 14, className: "aar-icon", "aria-hidden": "true" })
      : railIcon(call, label);

  return (
    <ToolChipRow
      first={first}
      last={last}
      failed={failed}
      index={index}
      label={node.primary || label}
      icon={icon}
      detail={filePath || commandPill ? undefined : detailText}
      fileBadgeName={filePath ? basename(filePath) : undefined}
      commandPill={commandPill}
      monoDetail={node.mono ?? (isCmd || def?.monoChip)}
      isActive={isActive}
      expandable={hasBody}
      open={open}
      onToggle={hasBody ? () => setOpen((v) => !v) : undefined}
      extraTrail={
        node.add !== undefined || node.del !== undefined ? (
          <span className="aar-diff-counts">
            {node.add ? <span className="aar-add">+{node.add}</span> : null}
            {node.del ? <span className="aar-del">−{node.del}</span> : null}
          </span>
        ) : undefined
      }
      body={
        <>
          {custom}
          {!custom && node.code && !isCmd && (
            <CodeBlock code={node.code} lineStart={node.lineStart ?? 1} />
          )}
          {!custom && isCmd && node.command && (
            <TerminalCommand
              command={node.command}
              output={node.output}
              exitCode={node.exitCode ?? 0}
              durationMs={node.durationMs}
              isRunning={isActive}
            />
          )}
          {node.diffRows && (
            <FileDiff
              file={node.diffFile || (typeof node.secondary === "string" ? node.secondary : "patch")}
              rows={node.diffRows}
            />
          )}
          {!isCmd && !node.diffRows && !node.code && node.codeSnippet && (
            <OutputDetail lines={String(node.codeSnippet).split("\n")} />
          )}
          {!isCmd && !node.diffRows && node.details?.length > 0 && (
            <div className="aar-detail-list">
              {node.details.map((line, i) => (
                <div key={i} className={cx("aar-detail-line", line.tone && `tone-${line.tone}`)}>
                  {line.text}
                </div>
              ))}
            </div>
          )}
          {node.sources?.length > 0 && (
            <div className="aar-sources">
              {node.sources.map((src, i) => (
                <a
                  key={i}
                  href={src.url || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="aar-source-pill"
                >
                  <Globe size={11} aria-hidden="true" />
                  <span>{src.name}</span>
                  <ExternalLink size={10} aria-hidden="true" />
                </a>
              ))}
            </div>
          )}
        </>
      }
    />
  );
}

/* ═══════════════ ThinkingState ═══════════════ */
export const ThinkingState = React.forwardRef(function ThinkingState(
  {
    nodes = [],
    tools = DEFAULT_TOOL_REGISTRY,
    autoPlay = false,
    defaultExpanded = false,
    workingLabel,
    onSettled,
    className = "",
    ...props
  },
  ref
) {
  const total = nodes.length;
  const [activeIndex, setActiveIndex] = React.useState(autoPlay ? 0 : total);
  const [isWorking, setIsWorking] = React.useState(autoPlay && total > 0);
  const [manualExpanded, setManualExpanded] = React.useState(
    typeof defaultExpanded === "boolean" ? defaultExpanded : null
  );
  const onSettledRef = React.useRef(onSettled);
  onSettledRef.current = onSettled;

  const advanceStep = React.useCallback(() => {
    setActiveIndex((prev) => {
      const next = prev + 1;
      if (next >= total) setIsWorking(false);
      return next;
    });
  }, [total]);

  React.useEffect(() => {
    if (!autoPlay || !isWorking || activeIndex >= total) return undefined;
    if (nodes[activeIndex]?.type === "reasoning") return undefined;
    const timer = setTimeout(advanceStep, 420);
    return () => clearTimeout(timer);
  }, [activeIndex, autoPlay, isWorking, total, nodes, advanceStep]);

  React.useEffect(() => {
    if (!isWorking && autoPlay) onSettledRef.current?.();
  }, [isWorking, autoPlay]);

  const revealedCount = Math.min(activeIndex + 1, total);
  const summary = React.useMemo(
    () =>
      toolGroupSummary(
        nodes.slice(0, revealedCount).map((n) => ({
          call: nodeToCall(n),
          is_error: n.status === "failed" || (n.exitCode ?? 0) > 0,
        }))
      ),
    [nodes, revealedCount]
  );

  const hasThought = nodes.some((n) => n.type === "reasoning");
  const title =
    workingLabel ??
    (summary ||
      (isWorking ? "Thinking…" : hasThought ? "Thought it through" : "Inspected evidence"));
  const expanded = manualExpanded !== null ? manualExpanded : isWorking;

  if (!total) return null;

  return (
    <div ref={ref} className={cx("aar-root", className)} {...props}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setManualExpanded((prev) => !(prev !== null ? prev : isWorking))}
        className="aar-group-head"
        style={{ height: TOOL_GROUP_HEADER_HEIGHT }}
      >
        <span className="aar-group-chev-wrap">
          <ChevronDown
            size={13}
            aria-hidden="true"
            className={cx("aar-group-chev", expanded && "is-open")}
          />
        </span>
        <span
          className={cx("aar-group-title aar-trunc", isWorking && "is-shimmer")}
          style={isWorking ? { animationDuration: `${SHIMMER_DURATION_MS}ms` } : undefined}
        >
          {title}
        </span>
      </button>

      <div className={cx("aar-fold", expanded && "is-open")}>
        <div className="aar-fold-inner">
          <div className="aar-tree">
            {nodes.slice(0, revealedCount).map((node, idx) => {
              const isNodeActive = idx === activeIndex && isWorking;
              const isNodeFinished = idx < activeIndex || !isWorking;
              if (node.type === "reasoning" && node.sentences?.length) {
                return (
                  <NestedReasoningBlock
                    key={node.id ?? idx}
                    sentences={node.sentences}
                    durationSeconds={node.durationSeconds}
                    isActive={isNodeActive}
                    isFinished={isNodeFinished}
                    onFinished={advanceStep}
                    first={idx === 0}
                    last={idx === total - 1}
                  />
                );
              }
              return (
                <TracePillRow
                  key={node.id ?? idx}
                  node={node}
                  isActive={isNodeActive}
                  toolRegistry={tools}
                  first={idx === 0}
                  last={idx === total - 1}
                  index={idx}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
});

/* ═══════════════ AgentWorkflow ═══════════════ */
export function AgentWorkflow({
  phases = [],
  tools,
  workingLabel,
  stream = false,
  defaultExpanded = false,
  onOpenInEditor = null,
  onProgress,
  onComplete,
  className = "",
  ...props
}) {
  return (
    <div className={cx("aar-workflow", className)} {...props}>
      {phases.map((phase, idx) => (
        <div key={idx} className="aar-phase">
          {phase.trace?.length > 0 && (
            <ThinkingState
              nodes={phase.trace}
              tools={tools}
              autoPlay={false}
              defaultExpanded={defaultExpanded}
              workingLabel={workingLabel}
            />
          )}
          {phase.message && (
            <div className="aar-phase-msg">
              {stream && idx === phases.length - 1 ? (
                <StreamingText
                  text={phase.message}
                  onOpenInEditor={onOpenInEditor}
                  onProgress={onProgress}
                  onComplete={onComplete}
                />
              ) : (
                <Markdown text={phase.message} onOpenInEditor={onOpenInEditor} />
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ═══════════════ WingOS AI Speed Mode Switcher ═══════════════ */
export function AiSpeedToggle({ value = "fast", onChange, disabled = false }) {
  const options = [
    { id: "fast", label: "Fast", meta: "~520 tok", title: "Fast · openai/gpt-oss-20b (~520 tokens max, lowest latency)" },
    { id: "balanced", label: "Smart", meta: "~1k tok", title: "Balanced · qwen/qwen3.8-27b (~1,050 tokens max)" },
    { id: "deep", label: "Deep", meta: "~1.8k tok", title: "Deep Planning · gpt-oss-120b planner + writer (~1,850 tokens max)" },
  ];
  return (
    <div className="aar-speed-toggle" role="radiogroup" aria-label="AI speed and token mode">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          role="radio"
          aria-checked={value === opt.id}
          disabled={disabled}
          title={opt.title}
          className={cx("aar-speed-btn", value === opt.id && "is-active")}
          onClick={() => onChange(opt.id)}
        >
          <span>{opt.label}</span>
        </button>
      ))}
    </div>
  );
}
