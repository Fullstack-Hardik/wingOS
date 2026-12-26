"use client";
import { useMemo, useState, useCallback } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Layers,
  FileCode2,
  Folder,
  Search,
  ArrowRight,
  ArrowLeft,
  Code2,
  X,
} from "lucide-react";
import { useTheme } from "./ThemeProvider";
import { buildFullRepoMap } from "../lib/repoGraph.mjs";

const CAT_COLORS = {
  "Pages & Routing": "#f08c5e",
  "Backend & API": "#34d399",
  "UI Components": "#60a5fa",
  "Utilities & Logic": "#a78bfa",
  "Config & Build": "#fbbf24",
  "Styles & Assets": "#f472b6",
  Tests: "#2dd4bf",
  Docs: "#94a3b8",
  "Core Modules": "#fb923c",
};

function OverviewNode({ data }) {
  return (
    <div className="mmNode mmOverview">
      <Handle type="source" position={Position.Right} />
      <div className="mmNodeHead">
        <Layers size={15} className="orange" />
        <strong>{data.title}</strong>
      </div>
      <p className="mmNodeSub">{data.subtitle}</p>
      <div className="mmMetrics">
        <span><b>{data.totalFiles}</b> files</span>
        <span><b>{data.totalRoutes}</b> routes</span>
        <span><b>{data.totalConnections}</b> links</span>
      </div>
    </div>
  );
}

function CategoryNode({ data }) {
  return (
    <div className="mmNode mmCategory" style={{ borderLeftColor: data.color }}>
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />
      <div className="mmNodeHead">
        <Folder size={14} style={{ color: data.color }} />
        <strong>{data.title}</strong>
      </div>
      <p className="mmNodeSub">{data.count} file{data.count === 1 ? "" : "s"}</p>
    </div>
  );
}

function FileNode({ data }) {
  return (
    <div
      className={"mmNode mmFile " + (data.selected ? "is-selected " : "") + (data.related ? "is-related" : "")}
      style={{ borderLeftColor: data.color }}
    >
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />
      <div className="mmNodeHead">
        <FileCode2 size={13} style={{ color: data.color }} />
        <strong title={data.file.path}>{data.file.name}</strong>
      </div>
      <p className="mmNodePath mono">{data.file.folder}</p>
      <p className="mmNodeDesc">{data.file.purpose}</p>
      <div className="mmBadges">
        {data.file.incoming.length > 0 && <span>in: {data.file.incoming.length}</span>}
        {data.file.outgoing.length > 0 && <span>out: {data.file.outgoing.length}</span>}
        {data.file.routes.length > 0 && <span className="orange">{data.file.routes.length} routes</span>}
      </div>
    </div>
  );
}

const NODE_TYPES = {
  overview: OverviewNode,
  category: CategoryNode,
  file: FileNode,
};

export default function RepoMindmap({
  repoName = "Repository",
  treeFiles = [],
  code = {},
  localFiles = [],
  onOpenFile = null,
}) {
  const { theme } = useTheme();
  const [search, setSearch] = useState("");
  const [layout,setLayout]=useState("folder");
  const [activeCat, setActiveCat] = useState("ALL");
  const [selectedFile, setSelectedFile] = useState(null);

  const repoMap = useMemo(
    () => buildFullRepoMap({ repoName, treeFiles, code, localFiles }),
    [repoName, treeFiles, code, localFiles],
  );

  const visibleCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    const folders=new Map();
    for(const file of repoMap.files) {
      if(!folders.has(file.folder)) folders.set(file.folder,[]);
      folders.get(file.folder).push(file);
    }
    const groups=layout==="folder"?Array.from(folders,([name,files])=>({name,files})):repoMap.categories;
    return groups
      .filter((c) => activeCat === "ALL" || c.name === activeCat)
      .map((c) => ({
        ...c,
        files: c.files.filter(
          (f) =>
            !q ||
            f.path.toLowerCase().includes(q) ||
            f.purpose.toLowerCase().includes(q) ||
            f.category.toLowerCase().includes(q),
        ),
      }))
      .filter((c) => c.files.length > 0);
  }, [repoMap, search, activeCat, layout]);

  const { nodes, edges } = useMemo(() => {
    const outNodes = [];
    const outEdges = [];

    const relatedSet = new Set();
    if (selectedFile) {
      for (const inc of selectedFile.incoming) relatedSet.add(inc);
      for (const out of selectedFile.outgoing) relatedSet.add(out);
    }

    // Place every file cleanly in columns grouped by category (zero overlapping!)
    const FILE_COL_X = 620;
    const FILE_ROW_H = 128;
    const FILE_COL_W = 280;
    const CAT_GAP_Y = 36;
    const FILES_PER_ROW = Math.max(1, Math.min(6, Math.ceil(Math.sqrt(repoMap.totalFiles/6))));

    let cursorY = 40;
    const categoryMidpoints = [];

    for (const cat of visibleCategories) {
      const color = CAT_COLORS[cat.name] || "#f08c5e";
      const rows = Math.ceil(cat.files.length / FILES_PER_ROW);
      const blockHeight = Math.max(FILE_ROW_H, rows * FILE_ROW_H);
      const catId = `cat:${cat.name}`;
      const catCenterY = cursorY + blockHeight / 2 - 36;
      categoryMidpoints.push(catCenterY);

      outNodes.push({
        id: catId,
        type: "category",
        position: { x: 310, y: catCenterY },
        data: { title: cat.name, count: cat.files.length, color },
      });

      outEdges.push({
        id: `e-root-${catId}`,
        source: "overview",
        target: catId,
        type: "smoothstep",
        style: { stroke: color, strokeWidth: 1.8, opacity: 0.7 },
      });

      cat.files.forEach((file, idx) => {
        const col = idx % FILES_PER_ROW;
        const row = Math.floor(idx / FILES_PER_ROW);
        const fx = FILE_COL_X + col * FILE_COL_W;
        const fy = cursorY + row * FILE_ROW_H;
        const isSelected = selectedFile?.path === file.path;
        const isRelated = relatedSet.has(file.path);

        outNodes.push({
          id: file.id,
          type: "file",
          position: { x: fx, y: fy },
          data: { file, color, selected: isSelected, related: isRelated },
        });

        outEdges.push({
          id: `e-${catId}-${file.id}`,
          source: catId,
          target: file.id,
          type: "smoothstep",
          style: {
            stroke: isSelected || isRelated ? color : "var(--line)",
            strokeWidth: isSelected || isRelated ? 2 : 1,
            opacity: selectedFile && !isSelected && !isRelated ? 0.25 : 0.75,
          },
        });
      });

      cursorY += blockHeight + CAT_GAP_Y;
    }

    // Highlight direct file-to-file import/connection edges for the selected file (and light overview edges).
    const filePathSet = new Set(visibleCategories.flatMap((c) => c.files.map((f) => f.path)));
    if (selectedFile) {
      for (const outPath of selectedFile.outgoing) {
        if (filePathSet.has(outPath)) {
          outEdges.push({
            id: `dep-out-${selectedFile.path}-${outPath}`,
            source: `file:${selectedFile.path}`,
            target: `file:${outPath}`,
            animated: true,
            label: "imports",
            type: "smoothstep",
            style: { stroke: "#60a5fa", strokeWidth: 2.2 },
          });
        }
      }
      for (const incPath of selectedFile.incoming) {
        if (filePathSet.has(incPath)) {
          outEdges.push({
            id: `dep-in-${incPath}-${selectedFile.path}`,
            source: `file:${incPath}`,
            target: `file:${selectedFile.path}`,
            animated: true,
            label: "used by",
            type: "smoothstep",
            style: { stroke: "#34d399", strokeWidth: 2.2 },
          });
        }
      }
    }

    const rootY = categoryMidpoints.length
      ? (categoryMidpoints[0] + categoryMidpoints[categoryMidpoints.length - 1]) / 2 - 20
      : 160;

    outNodes.unshift({
      id: "overview",
      type: "overview",
      position: { x: 20, y: rootY },
      data: {
        title: repoMap.repoName || "Repository Overview",
        subtitle: "Architecture & file-level map",
        totalFiles: repoMap.totalFiles,
        totalRoutes: repoMap.totalRoutes,
        totalConnections: repoMap.totalConnections,
      },
    });

    if(!selectedFile) {
      for (const file of repoMap.files) {
        if(!filePathSet.has(file.path)) continue;
        for(const dest of file.outgoing) {
          if(filePathSet.has(dest)) outEdges.push({
            id:JSON.stringify([file.path,dest]),source:file.id,target:"file:"+dest,
            type:"smoothstep",style:{stroke:"#41b89a",strokeWidth:1.6,opacity:0.7}
          });
        }
      }
    }
    return { nodes: outNodes, edges: outEdges };
  }, [repoMap, visibleCategories, selectedFile]);

  const handleNodeClick = useCallback((_, node) => {
    if (node.type === "file") {
      setSelectedFile(node.data.file);
    } else if (node.type === "overview") {
      setSelectedFile(null);
    }
  }, []);

  const jumpToFile = useCallback(
    (pathStr) => {
      const found = repoMap.files.find((f) => f.path === pathStr);
      if (found) setSelectedFile(found);
    },
    [repoMap.files],
  );

  if (!repoMap.totalFiles) {
    return (
      <div className="chartEmpty">
        Connect a GitHub repository or scan a local folder to render the full repository file mindmap (Overview + every file, purpose &amp; connections).
      </div>
    );
  }

  return (
    <div className="mmContainer">
      <div className="mmToolbar row spread wrap gap">
        <div className="row gap wrap" style={{ flex: 1 }}>
          <div className="searchBox" style={{ maxWidth: 280 }}>
            <Search size={14} className="dim" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${repoMap.totalFiles} repo files…`}
            />
          </div>
          <div className="row gap wrap">
            <button
              type="button"
              className={"pillBtn " + (activeCat === "ALL" ? "active" : "")}
              onClick={() => setActiveCat("ALL")}
            >
              All ({repoMap.totalFiles})
            </button>
            <select aria-label="Group map by" value={layout} onChange={e=>{setLayout(e.target.value);setActiveCat("ALL");setSelectedFile(null)}}>
              <option value="folder">Folders and imports</option><option value="category">File roles</option>
            </select>
            {layout==="category" && repoMap.categories.map((c) => (
              <button
                key={c.name}
                type="button"
                className={"pillBtn " + (activeCat === c.name ? "active" : "")}
                onClick={() => setActiveCat(c.name)}
              >
                {c.name} ({c.files.length})
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className={"mmGrid " + (selectedFile ? "has-inspector" : "")}>
        <div className="flowCanvas mmCanvas">
          <ReactFlow key={layout+activeCat+repoMap.repoName} onlyRenderVisibleElements
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            colorMode={theme}
            onNodeClick={handleNodeClick}
            fitView
            fitViewOptions={{ padding: 0.16 }}
            minZoom={0.02}
            maxZoom={1.6}
          >
            <Background gap={22} size={1} />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>

        {selectedFile && (
          <aside className="mmInspector surface pad flow">
            <div className="row spread">
              <span className="pillBadge">{selectedFile.category}</span>
              <button
                type="button"
                className="icon"
                aria-label="Close file inspector"
                onClick={() => setSelectedFile(null)}
              >
                <X size={15} />
              </button>
            </div>
            <div>
              <h3 style={{ overflowWrap: "anywhere" }}>{selectedFile.name}</h3>
              <p className="mono dim" style={{ fontSize: 11, overflowWrap: "anywhere" }}>
                {selectedFile.path}
              </p>
            </div>

            <div className="mmDetailBlock">
              <span className="label">Kis liye hai (Purpose)</span>
              <p>{selectedFile.purpose}</p>
            </div>

            <div className="mmDetailBlock">
              <span className="label">Kya karti hai (Role &amp; Summary)</span>
              <p>{selectedFile.summary}</p>
            </div>

            {selectedFile.routes.length > 0 && (
              <div className="mmDetailBlock">
                <span className="label">Routes ({selectedFile.routes.length})</span>
                <div className="mmLinkList">
                  {selectedFile.routes.slice(0, 10).map((r, i) => (
                    <div key={i} className="mono" style={{ fontSize: 11 }}>
                      <span className="orange">{r.method}</span> {r.path} <span className="dim">L{r.line}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mmDetailBlock">
              <span className="label row gap">
                <ArrowLeft size={12} /> Connected From (Incoming · {selectedFile.incoming.length})
              </span>
              {selectedFile.incoming.length ? (
                <div className="mmLinkList">
                  {selectedFile.incoming.map((inc) => (
                    <button key={inc} type="button" className="mmLinkBtn mono" onClick={() => jumpToFile(inc)}>
                      {inc}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="hint" style={{ marginTop: 2 }}>Entry point, route, or unreferenced in scanned imports.</p>
              )}
            </div>

            <div className="mmDetailBlock">
              <span className="label row gap">
                <ArrowRight size={12} /> Connects To (Outgoing · {selectedFile.outgoing.length})
              </span>
              {selectedFile.outgoing.length ? (
                <div className="mmLinkList">
                  {selectedFile.outgoing.map((out) => (
                    <button key={out} type="button" className="mmLinkBtn mono" onClick={() => jumpToFile(out)}>
                      {out}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="hint" style={{ marginTop: 2 }}>No internal file imports detected in scanned subset.</p>
              )}
            </div>

            {selectedFile.externalImports.length > 0 && (
              <div className="mmDetailBlock">
                <span className="label">External Packages</span>
                <div className="pkgChips">
                  {selectedFile.externalImports.map((pkg) => (
                    <span key={pkg} className="pkgChip mono">{pkg}</span>
                  ))}
                </div>
              </div>
            )}

            {onOpenFile && (
              <button
                type="button"
                className="btn small full"
                onClick={() => onOpenFile(selectedFile.path)}
              >
                <Code2 size={14} /> Open in CodeMirror 6
              </button>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
