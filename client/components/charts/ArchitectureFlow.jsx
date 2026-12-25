"use client";
import { useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTheme } from "../ThemeProvider";

function extractHost(pathStr) {
  const s = String(pathStr || "");
  const first = s.split("/")[0];
  if (first && (first.includes(".") || first.includes(":"))) return first;
  return "";
}

export default function ArchitectureFlow({ project, network = [], code = { routes: [], packages: [], imports: [] } }) {
  const { theme } = useTheme();
  const [mode, setMode] = useState("system"); // "system" | "deps"
  const [selected, setSelected] = useState(null);

  const systemGraph = useMemo(() => {
    const nodes = [];
    const edges = [];

    nodes.push({
      id: "client",
      position: { x: 40, y: 140 },
      data: { label: "Browser / Client", kind: "Client", detail: "Initiates requests & renders UI" },
      style: { border: "1px solid #f08c5e", borderRadius: 10, padding: "10px 14px", fontWeight: 600 },
    });

    // Discover unique backend/service hosts from project URL + observed network
    const primaryHost = project?.url ? new URL(project.url).host : "App Backend";
    const servicesMap = new Map();
    servicesMap.set(primaryHost, { count: 0, failures: 0, primary: true });

    for (const r of network) {
      const h = extractHost(r.path) || primaryHost;
      const cur = servicesMap.get(h) || { count: 0, failures: 0, primary: h === primaryHost };
      cur.count++;
      if (!r.status || r.status >= 400) cur.failures++;
      servicesMap.set(h, cur);
    }

    const services = [...servicesMap.entries()].slice(0, 8);
    services.forEach(([host, stats], i) => {
      const id = `svc-${i}`;
      const unhealthy = stats.failures > 0;
      nodes.push({
        id,
        position: { x: 310, y: 40 + i * 110 },
        data: {
          label: `${stats.primary ? "Primary: " : "Service: "}${host}`,
          kind: stats.primary ? "Backend Service" : "Observed Host",
          detail: `${stats.count} observed requests · ${stats.failures} failed/unreadable`,
        },
        style: {
          border: `1px solid ${unhealthy ? "#ef4444" : "#34d399"}`,
          borderRadius: 10,
          padding: "10px 14px",
        },
      });
      edges.push({
        id: `e-client-${id}`,
        source: "client",
        target: id,
        animated: unhealthy,
        label: stats.count ? `${stats.count} req` : "configured",
        style: { stroke: unhealthy ? "#ef4444" : "#f08c5e" },
      });
    });

    const routes = (code?.routes || []).slice(0, 8);
    routes.forEach((rt, idx) => {
      const id = `rt-${idx}`;
      nodes.push({
        id,
        position: { x: 610, y: 20 + idx * 70 },
        data: {
          label: `${rt.method} ${rt.path}`,
          kind: "Route Handler",
          detail: `${rt.file}:${rt.line}`,
        },
        style: {
          border: "1px solid #60a5fa",
          borderRadius: 8,
          padding: "7px 11px",
          fontSize: 12,
        },
      });
      edges.push({
        id: `e-svc0-${id}`,
        source: "svc-0",
        target: id,
        style: { stroke: "#60a5fa" },
      });
    });

    return { nodes, edges };
  }, [project, network, code]);

  const depsGraph = useMemo(() => {
    const nodes = [];
    const edges = [];
    const pkgs = (code?.packages || []).slice(0, 12);
    const imports = (code?.imports || []).slice(0, 14);

    if (!pkgs.length && !imports.length) return { nodes, edges };

    nodes.push({
      id: "repo-root",
      position: { x: 40, y: 150 },
      data: {
        label: code?.repo || project?.name || "Repository",
        kind: "Source Root",
        detail: `${code?.files || 0} scanned files · ${pkgs.length} packages`,
      },
      style: { border: "1px solid #f08c5e", borderRadius: 10, padding: "10px 14px", fontWeight: 600 },
    });

    pkgs.forEach((p, idx) => {
      const id = `pkg-${idx}`;
      nodes.push({
        id,
        position: { x: 330, y: 20 + idx * 62 },
        data: {
          label: `${p.name} (${p.version})`,
          kind: p.dev ? "Dev Dependency" : "Dependency",
          detail: `Declared in ${p.file}`,
        },
        style: {
          border: `1px solid ${p.dev ? "#94a3b8" : "#34d399"}`,
          borderRadius: 8,
          padding: "7px 11px",
          fontSize: 12,
        },
      });
      edges.push({
        id: `e-root-${id}`,
        source: "repo-root",
        target: id,
        style: { stroke: p.dev ? "#94a3b8" : "#34d399" },
      });
    });

    const seenModules = new Set();
    imports.forEach((imp, idx) => {
      const fromId = `mod-${imp.from}`;
      if (!seenModules.has(fromId) && seenModules.size < 10) {
        seenModules.add(fromId);
        nodes.push({
          id: fromId,
          position: { x: 630, y: 20 + seenModules.size * 62 },
          data: { label: imp.from, kind: "Source File", detail: `Imports ${imp.target}` },
          style: { border: "1px solid #60a5fa", borderRadius: 8, padding: "7px 11px", fontSize: 12 },
        });
        edges.push({
          id: `e-imp-${idx}`,
          source: "repo-root",
          target: fromId,
          style: { stroke: "#60a5fa" },
        });
      }
    });

    return { nodes, edges };
  }, [code, project]);

  const active = mode === "system" ? systemGraph : depsGraph;

  return (
    <div className="flow">
      <div className="row spread stack gap">
        <div className="modeToggle">
          <button
            type="button"
            className={mode === "system" ? "active" : ""}
            onClick={() => {
              setMode("system");
              setSelected(null);
            }}
          >
            System &amp; Service Map
          </button>
          <button
            type="button"
            className={mode === "deps" ? "active" : ""}
            onClick={() => {
              setMode("deps");
              setSelected(null);
            }}
          >
            Repository Dependencies
          </button>
        </div>
        <span className="mono dim" style={{ fontSize: 11 }}>
          {active.nodes.length} nodes · {active.edges.length} edges (observed only)
        </span>
      </div>

      {!active.nodes.length ? (
        <div className="chartEmpty">
          {mode === "deps"
            ? "Scan a local folder or GitHub repository in Source Code to map dependencies and imports."
            : "Add requests or scan source code to render the architecture map."}
        </div>
      ) : (
        <div className="flowCanvas">
          <ReactFlow
            nodes={active.nodes}
            edges={active.edges}
            colorMode={theme}
            fitView
            onNodeClick={(_, node) => setSelected(node.data)}
          >
            <Background gap={18} size={1} />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>
      )}

      {selected && (
        <div className="surface pad mono" style={{ fontSize: 12 }}>
          <strong className="orange">{selected.kind}:</strong> {selected.label} —{" "}
          <span className="dim">{selected.detail}</span>
        </div>
      )}
    </div>
  );
}
