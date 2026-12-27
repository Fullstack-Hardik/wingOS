"use client";
import { useMemo, useState, useEffect } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { javascript } from "@codemirror/lang-javascript";
import { html } from "@codemirror/lang-html";
import { css } from "@codemirror/lang-css";
import { json } from "@codemirror/lang-json";
import { python } from "@codemirror/lang-python";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView, Decoration } from "@codemirror/view";
import { StateField, StateEffect } from "@codemirror/state";
import {
  File,
  Folder,
  FolderOpen,
  Search,
  Copy,
  Check,
  ExternalLink,
  X,
  Lock,
  Loader2,
  AlertTriangle,
  Download,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";

function buildFileTree(files = []) {
  const root = { name: "", path: "", type: "folder", children: new Map() };
  for (const f of files) {
    const parts = String(f.path || "").split("/").filter(Boolean);
    let node = root;
    let cur = "";
    parts.forEach((part, idx) => {
      cur = cur ? `${cur}/${part}` : part;
      const isLast = idx === parts.length - 1;
      if (isLast) {
        node.children.set(part, {
          name: part,
          path: f.path,
          type: "file",
          sensitive: Boolean(f.sensitive),
        });
      } else {
        if (!node.children.has(part)) {
          node.children.set(part, { name: part, path: cur, type: "folder", children: new Map() });
        }
        node = node.children.get(part);
      }
    });
  }
  const toSortedArray = (map) =>
    [...map.values()]
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "folder" ? -1 : 1))
      .map((item) => (item.type === "folder" ? { ...item, children: toSortedArray(item.children) } : item));
  return toSortedArray(root.children);
}

function FileTreeNode({ node, activePath, forceOpen, onSelectFile }) {
  const [open, setOpen] = useState(true);
  const isOpen = forceOpen || open;

  if (node.type === "folder") {
    return (
      <div className="ftGroup">
        <button
          type="button"
          className="ftRow ftFolder"
          aria-expanded={isOpen}
          onClick={() => setOpen((o) => !o)}
        >
          {isOpen ? <FolderOpen size={14} /> : <Folder size={14} />}
          <span>{node.name}</span>
        </button>
        {isOpen && (
          <div className="ftChildren">
            {node.children.map((ch) => (
              <FileTreeNode
                key={ch.path}
                node={ch}
                activePath={activePath}
                forceOpen={forceOpen}
                onSelectFile={onSelectFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const isActive = activePath === node.path;
  return (
    <button
      type="button"
      className={"ftRow ftFile " + (isActive ? "active" : "")}
      disabled={node.sensitive}
      title={node.sensitive ? "Sensitive file blocked" : node.path}
      onClick={() => onSelectFile(node.path)}
    >
      {node.sensitive ? <Lock size={13} className="dim" /> : <File size={13} />}
      <span>{node.name}</span>
    </button>
  );
}

const setHighlightLines = StateEffect.define();

function highlightLinesExtension(lineNums = []) {
  const valid = new Set(lineNums.filter((n) => Number.isInteger(n) && n >= 1));
  return StateField.define({
    create() {
      return Decoration.none;
    },
    update(deco, tr) {
      for (const e of tr.effects) {
        if (e.is(setHighlightLines)) return e.value;
      }
      if (!valid.size && deco === Decoration.none) return deco;
      const builder = [];
      for (const num of [...valid].sort((a, b) => a - b)) {
        if (num <= tr.state.doc.lines) {
          const line = tr.state.doc.line(num);
          builder.push(
            Decoration.line({ class: "cm-wing-error-line" }).range(line.from),
          );
        }
      }
      return Decoration.set(builder);
    },
    provide: (f) => EditorView.decorations.from(f),
  });
}

function getLangExtension(filePath = "") {
  const lower = filePath.toLowerCase();
  if (/\.(tsx|ts)$/.test(lower)) return [javascript({ jsx: true, typescript: true })];
  if (/\.(jsx|js|mjs|cjs)$/.test(lower)) return [javascript({ jsx: true })];
  if (/\.(html?|xml|svg)$/.test(lower)) return [html()];
  if (/\.(css|scss)$/.test(lower)) return [css()];
  if (/\.json$/.test(lower)) return [json()];
  if (/\.py$/.test(lower)) return [python()];
  if (/\.md$/.test(lower)) return [markdown()];
  return [];
}

export default function CodeViewer({
  files = [],
  activeFile = null,
  openTabs = [],
  highlightLines = [],
  suggestedDiff = null,
  loadingFile = false,
  error = "",
  repo = "",
  branch = "HEAD",
  onSelectFile,
  onCloseTab,
}) {
  const { theme } = useTheme();
  const [fileQuery, setFileQuery] = useState("");
  const [codeQuery, setCodeQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [mediaZoom, setMediaZoom] = useState(1);

  const isImage =
    activeFile?.mediaType === "image" ||
    /\.(png|jpe?g|webp|gif|svg|avif|ico|bmp)$/i.test(activeFile?.path || "");
  const isPdf =
    activeFile?.mediaType === "pdf" ||
    /\.pdf$/i.test(activeFile?.path || "");
  const mediaSrc = activeFile?.dataUrl || "";

  const filteredFiles = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [files, fileQuery]);

  const fileTree = useMemo(() => buildFileTree(filteredFiles), [filteredFiles]);

  const codeMatches = useMemo(() => {
    const q = codeQuery.trim().toLowerCase();
    if (!q || !activeFile?.content) return [];
    const lines = activeFile.content.split(/\r?\n/);
    const hits = [];
    lines.forEach((line, idx) => {
      if (line.toLowerCase().includes(q) && hits.length < 30) {
        hits.push({ line: idx + 1, text: line.trim().slice(0, 140) });
      }
    });
    return hits;
  }, [codeQuery, activeFile]);

  const extensions = useMemo(
    () => [
      ...getLangExtension(activeFile?.path || ""),
      EditorView.lineWrapping,
      highlightLinesExtension(highlightLines),
    ],
    [activeFile?.path, highlightLines],
  );

  useEffect(() => {
    setShowDiff(false);
    setMediaZoom(1);
  }, [activeFile?.path]);

  async function copyContent() {
    if (!activeFile?.content) return;
    await navigator.clipboard.writeText(activeFile.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  const githubUrl =
    activeFile?.htmlUrl ||
    (repo && activeFile?.path
      ? `https://github.com/${repo}/blob/${encodeURIComponent(branch)}/${activeFile.path.split("/").map(encodeURIComponent).join("/")}`
      : "");

  return (
    <div className="cmWorkspace surface">
      {/* File Explorer Sidebar */}
      <aside className="cmSidebar">
        <div className="cmSearchWrap">
          <Search size={13} className="dim" />
          <input
            value={fileQuery}
            onChange={(e) => setFileQuery(e.target.value)}
            placeholder={`Filter ${files.length} files…`}
          />
        </div>
        <div className="cmFileList ftTree" role="tree" aria-label="Repository file tree">
          {fileTree.map((node) => (
            <FileTreeNode
              key={node.path}
              node={node}
              activePath={activeFile?.path || ""}
              forceOpen={Boolean(fileQuery.trim())}
              onSelectFile={onSelectFile}
            />
          ))}
          {!filteredFiles.length && (
            <p className="hint" style={{ padding: 12 }}>No files match.</p>
          )}
        </div>
      </aside>

      {/* Main CodeMirror 6 Editor Pane */}
      <div className="cmMain">
        <div className="cmTabs">
          {openTabs.map((tabPath) => (
            <div key={tabPath} className={"cmTab " + (activeFile?.path === tabPath ? "active" : "")}>
              <button type="button" onClick={() => onSelectFile(tabPath)} className="mono">
                {tabPath.split("/").pop()}
              </button>
              <button type="button" aria-label={`Close ${tabPath}`} onClick={() => onCloseTab(tabPath)}>
                <X size={12} />
              </button>
            </div>
          ))}
        </div>

        <div className="cmToolbar row spread wrap gap">
          <div className="row gap wrap">
            <span className="mono dim" style={{ fontSize: 11 }}>
              {activeFile?.path || "Select a file from the explorer"}
            </span>
            <span className="pillBadge" style={{ fontSize: 10 }}>
              <Lock size={10} style={{ display: "inline", marginRight: 4 }} /> Read-Only
            </span>
            {highlightLines.length > 0 && (
              <span className="sevTag medium">
                <AlertTriangle size={10} style={{ display: "inline", marginRight: 3 }} />
                {highlightLines.length} highlighted line{highlightLines.length === 1 ? "" : "s"}
              </span>
            )}
          </div>
          <div className="row gap">
            {activeFile?.content && (
              <>
                <div className="searchBox" style={{ maxWidth: 190, padding: "0 8px" }}>
                  <Search size={12} className="dim" />
                  <input
                    style={{ fontSize: 11, padding: "4px 0" }}
                    value={codeQuery}
                    onChange={(e) => setCodeQuery(e.target.value)}
                    placeholder="Find in file…"
                  />
                </div>
                {suggestedDiff && (
                  <button type="button" className="btn small secondary" onClick={() => setShowDiff((d) => !d)}>
                    {showDiff ? "View Source" : "Diff Preview"}
                  </button>
                )}
                <button type="button" className="icon" onClick={copyContent} title="Copy code" aria-label="Copy code">
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </button>
              </>
            )}
            {githubUrl && (
              <a className="icon" href={githubUrl} target="_blank" rel="noreferrer" title="Open on GitHub" aria-label="Open on GitHub">
                <ExternalLink size={14} />
              </a>
            )}
          </div>
        </div>

        {activeFile?.content && <details className="wingDetails">
          <summary>File overview · {activeFile.content.split("\n").length} lines</summary>
          <div>{activeFile.path.split("/").join(" → ")}</div>
          <p>{/\.css$/.test(activeFile.path) ? "Styles and layout rules" :
            /package\.json$/.test(activeFile.path) ? "Package metadata, dependencies and scripts" :
            /\.md$/.test(activeFile.path) ? "Markdown documentation" :
            /\.[jt]sx$/.test(activeFile.path) ? "Source with JSX markup" : "Read-only source"}</p>
          <p>Named declarations · {Array.from(activeFile.content.matchAll(/^(?:export (?:default )?)?(?:async )?(?:function|class|def|const) (\w+)/gm), m => m[1]).slice(0, 12).join(", ") || "None detected"}</p>
        </details>}
        {codeMatches.length > 0 && (
          <div className="cmMatchBar mono">
            {codeMatches.length} match{codeMatches.length === 1 ? "" : "es"}:{" "}
            {codeMatches.slice(0, 5).map((m) => `L${m.line}`).join(", ")}
          </div>
        )}

        {error && <div className="alert" style={{ margin: 10 }}>{error}</div>}

        {loadingFile ? (
          <div className="cmEmpty">
            <Loader2 size={16} className="spin orange" /> Loading file…
          </div>
        ) : (isImage || isPdf) && mediaSrc ? (
          <div className="cmMediaWrap">
            <div className="cmMediaBar">
              <span className="mono dim" style={{ fontSize: 11.5 }}>
                {isPdf ? "PDF Document" : activeFile?.mimeType || "Image"}
                {activeFile?.size ? ` · ${(activeFile.size / 1024).toFixed(1)} KB` : ""}
              </span>
              <div className="row gap">
                {isImage && (
                  <>
                    <button type="button" className="icon" onClick={() => setMediaZoom((z) => Math.max(0.5, z - 0.25))} aria-label="Zoom out"><ZoomOut size={14} /></button>
                    <span className="mono dim" style={{ fontSize: 11 }}>{Math.round(mediaZoom * 100)}%</span>
                    <button type="button" className="icon" onClick={() => setMediaZoom((z) => Math.min(3, z + 0.25))} aria-label="Zoom in"><ZoomIn size={14} /></button>
                  </>
                )}
                <a className="btn small secondary" href={mediaSrc} download={activeFile?.path?.split("/").pop() || "file"}>
                  <Download size={13} /> Download
                </a>
              </div>
            </div>
            <div className="cmMediaStage">
              {isPdf ? (
                <iframe title={activeFile?.path || "PDF preview"} src={mediaSrc} className="mgPdfFrame" />
              ) : (
                <img
                  src={mediaSrc}
                  alt={activeFile?.path || "Preview"}
                  style={{ transform: `scale(${mediaZoom})`, transition: "transform 160ms ease" }}
                />
              )}
            </div>
          </div>
        ) : showDiff && suggestedDiff ? (
          <pre className="response cmDiff">{suggestedDiff}</pre>
        ) : activeFile?.content != null ? (
          <div className="cmEditorWrap">
            <CodeMirror
              value={activeFile.content}
              height="480px"
              theme={theme === "light" ? "light" : "dark"}
              readOnly
              editable={false}
              extensions={extensions}
              basicSetup={{
                lineNumbers: true,
                foldGutter: true,
                highlightActiveLineGutter: true,
                bracketMatching: true,
              }}
            />
          </div>
        ) : (
          <div className="cmEmpty">
            Choose any repository file on the left to inspect it with CodeMirror 6 syntax highlighting, line numbers, and code folding.
          </div>
        )}
      </div>
    </div>
  );
}
