"use client";
import { useMemo, useState } from "react";
import {
  Folder,
  FolderOpen,
  FileText,
  FileCode2,
  FileJson,
  Lock,
  Search,
  ChevronRight,
  ChevronDown,
  Waypoints,
  Bookmark,
  Clock,
} from "lucide-react";
import { treeFor } from "./model.mjs";

function Branch({ tree, depth = 0, openFile, expand }) {
  const [expanded, setExpanded] = useState(new Set());
  const [limit, setLimit] = useState(100);
  const sorted = useMemo(
    () =>
      [...tree].sort(
        ([a, x], [b, y]) => Number(y instanceof Map) - Number(x instanceof Map) || a.localeCompare(b),
      ),
    [tree],
  );
  return (
    <>
      {sorted.slice(0, limit).map(([name, item]) => {
        const folder = item instanceof Map,
          open = expanded.has(name) || expand;
        const Icon = folder
          ? open
            ? FolderOpen
            : Folder
          : item.sensitive
            ? Lock
            : /json$/i.test(name)
              ? FileJson
              : /\.(js|tsx?|jsx|py|css|html|mjs)$/i.test(name)
                ? FileCode2
                : FileText;
        return (
          <div key={name}>
            <button
              type="button"
              className="labFile"
              title={folder ? name : item.path}
              disabled={!folder && item.sensitive}
              style={{ paddingLeft: 8 + Math.min(depth, 12) * 13 }}
              aria-expanded={folder ? open : undefined}
              onClick={() => {
                if (!folder) return openFile(item);
                const next = new Set(expanded);
                open ? next.delete(name) : next.add(name);
                setExpanded(next);
              }}
            >
              {folder ? (
                open ? (
                  <ChevronDown size={12} />
                ) : (
                  <ChevronRight size={12} />
                )
              ) : (
                <span style={{ width: 12 }} />
              )}
              <Icon size={14} />
              <span>{name}</span>
              {!folder && item.size != null && (
                <small>{item.size >= 1024 ? (item.size / 1024).toFixed(1) + " KB" : item.size + " B"}</small>
              )}
            </button>
            {folder && open && depth < 40 && (
              <Branch tree={item} depth={depth + 1} openFile={openFile} expand={expand} />
            )}
          </div>
        );
      })}
      {limit < tree.size && <button onClick={() => setLimit(limit + 100)}>Show more ({tree.size - limit})</button>}
    </>
  );
}

export default function Explorer({
  sourceApis,
  coverage,
  files,
  apis,
  openFile,
  load,
  busy,
  children,
  pane,
  setPane,
  running,
}) {
  const [limit,setLimit]=useState(60);
  const [query, setQuery] = useState("");
  const [method, setMethod] = useState("");
  const q = query.toLowerCase().trim();
  const tree = useMemo(() => treeFor(files.filter((f) => f.path?.toLowerCase().includes(q))), [files, q]);
  const [showOther, setShowOther] = useState(false);
  const sourceOnly = sourceApis.length > 0 && !showOther;
  const list = sourceOnly ? sourceApis : apis;
  const matches = list.filter(
    (a) => (!method || method === a.method) && (a.method + " " + a.url + " " + a.source).toLowerCase().includes(q),
  );
  return (
    <aside className="labSide">
      <div className="labTabs">
        {[
          ["APIs", Waypoints],
          ["Files", FolderOpen],
          ["Saved", Bookmark],
          ["History", Clock],
        ].map(([label, Icon]) => (
          <button
            key={label} title={label} aria-label={label}
            disabled={running}
            aria-pressed={pane === label}
            onClick={() => {
              setPane(label);
              setQuery("");setLimit(60);setMethod("");
            }}
          >
            <Icon size={17} />
          </button>
        ))}
      </div>
      {["Files", "APIs"].includes(pane) && (
        <div className="labFilter">
          <Search size={14} />
          <input
            aria-label={pane==="APIs"?"Search endpoints":"Search files"}
            value={query}
            type="search"
            placeholder={pane === "APIs" ? "Filter by path or file" : "Filter files"}
            onChange={(e) => {setQuery(e.target.value);setLimit(60)}}
          />
        </div>
      )}
      {pane === "APIs" && (
        <div className="routePanel">
          <div className="row spread">
            <strong>
              {sourceOnly ? "Source routes" : "Project requests"} · {list.length}
            </strong>
            {!!sourceApis.length && (
              <button
                onClick={() => {
                  setShowOther(!showOther);
                  setMethod("");
                }}
              >
                {sourceOnly ? "Include history" : "Source only"}
              </button>
            )}
          </div>
          {coverage && <small className="dim">{coverage}</small>}
          <select className="routeMethod" aria-label="Filter by HTTP method" value={method}
            onChange={e=>{setMethod(e.target.value);setLimit(60)}}>
            <option value="">All methods ({list.length})</option>
            {[...new Set(list.map(r=>r.method))].map(m=>
              <option key={m} value={m}>{m} ({list.filter(r=>r.method===m).length})</option>)}
          </select>
          {!sourceApis.length && <small>Connect source or sync the repository to discover routes.</small>}
        </div>
      )}
      <div className="labList">
        {pane === "Files" && (
          <>
            <div className="labMeta">Project files · {files.length}</div>
            {tree.size ? (
              <Branch tree={tree} openFile={openFile} expand={!!q} />
            ) : (
              <p>{files.length ? "No matches" : "Connect a folder or repository in Source & Mindmap."}</p>
            )}
          </>
        )}
        {pane === "APIs" && (
          <>
            <div className="labMeta">{matches.length} endpoints {(q||method)&&<button type="button" onClick={()=>{setQuery("");setMethod("");setLimit(60)}}>Clear filters</button>}</div>
            {!matches.length && (
              <p>
                {apis.length
                  ? "No matching endpoints."
                  : "Enter an API URL, import a collection or attach project code."}
              </p>
            )}
            {matches.slice(0,limit).map((a) => (
              <button
                key={a.method + a.url}
                disabled={busy}
                className="labEndpoint"
                title={a.url + " · " + a.source}
                onClick={() => load(a)}
              >
                <b data-method={a.method}>{a.method}</b>
                <span>
                  {a.url.replace(/^https?:\/\/[^/]+/, "") || "/"}
                  <small>
                    {a.url.match(/^https?:\/\/([^/]+)/)?.[1]} · {a.source}
                  </small>
                </span>
              </button>
            ))}
            {matches.length>limit&&<button type="button" onClick={()=>setLimit(limit+60)}>Show more · {matches.length-limit} remaining</button>}
          </>
        )}
        {children}
      </div>
    </aside>
  );
}
