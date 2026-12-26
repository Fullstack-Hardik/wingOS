"use client";
import { useMemo, useState } from "react";
import {
  FileCode2,
  GitBranch,
  Layers,
  Link2,
  Package,
  Search,
  AlertTriangle,
  ArrowRight,
  ExternalLink,
} from "lucide-react";
import { buildFullRepoMap } from "../lib/repoGraph.mjs";
import MetricInfo from "./MetricInfo";
import { EditorialStatStrip } from "./DashboardBento";

const roles = new Map(
  Object.entries({
    express: "HTTP routing & middleware",
    helmet: "Defensive response headers",
    cors: "Cross-origin browser access",
    "express-rate-limit": "Request rate limiting",
    zod: "Input schema validation",
    joi: "Input schema validation",
    "cookie-parser": "Reads request cookies",
    mongoose: "MongoDB data models",
    mongodb: "MongoDB client",
    "better-auth": "Account & session management",
    jsonwebtoken: "Token handling",
    bcrypt: "Password hashing",
    bcryptjs: "Password hashing",
    react: "Interface rendering",
    next: "React app & route framework",
    axios: "HTTP client",
    dotenv: "Environment settings loader",
    morgan: "HTTP access logs",
    passport: "Auth middleware",
  }),
);

export default function SourceReview({ code, treeFiles, openFile }) {
  const map = useMemo(() => buildFullRepoMap({ code, treeFiles }), [code, treeFiles]);
  const packages = code.packages || [];
  const middleware = code.middleware || [];
  const notes = code.notes || [];
  const linked = map.files.filter((f) => f.outgoing.length);

  const [pkgQuery, setPkgQuery] = useState("");
  const [showAllPkgs, setShowAllPkgs] = useState(false);
  const [showAllFlows, setShowAllFlows] = useState(false);

  const filteredPkgs = useMemo(() => {
    const q = pkgQuery.trim().toLowerCase();
    if (!q) return packages;
    return packages.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.file || "").toLowerCase().includes(q) ||
        (roles.get(p.name) || "").toLowerCase().includes(q),
    );
  }, [packages, pkgQuery]);

  if (!code.files) {
    return (
      <section className="auditPanel">
        <div className="auditPanelHead">
          <div>
            <h3>Source evidence</h3>
            <p>Static repository signals for middleware, routes, imports, and packages</p>
          </div>
          <FileCode2 size={19} />
        </div>
        <p className="auditEmpty">
          Load a GitHub repository or import a local folder in Source &amp; Mindmap to review declared dependencies and middleware.
        </p>
      </section>
    );
  }

  const shownPkgs = showAllPkgs ? filteredPkgs : filteredPkgs.slice(0, 18);
  const shownFlows = showAllFlows ? linked : linked.slice(0, 10);

  return (
    <section className="auditPanel flow">
      <div className="auditPanelHead">
        <div>
          <h3>Source evidence</h3>
          <p>
            {code.files} files read · {code.available ?? "Unknown"} eligible · {code.skipped ?? 0} skipped. Static review does not certify runtime security.
          </p>
        </div>
        <FileCode2 size={19} />
      </div>

      <EditorialStatStrip
        items={[
          {
            id: "src-files",
            value: String(code.files ?? 0),
            unit: "",
            title: "Files read",
            subtitle: "Secrets & build dirs excluded",
            chart: <FileCode2 size={19} className="dim" />,
          },
          {
            id: "src-routes",
            value: String(code.routes?.length ?? 0),
            unit: "",
            title: "Route declarations",
            subtitle: "Static handlers discovered",
            chart: <GitBranch size={19} className="dim" />,
          },
          {
            id: "src-mw",
            value: String(middleware.length),
            unit: "",
            title: "Middleware calls",
            subtitle: "app.use / router.use refs",
            chart: <Layers size={19} className="dim" />,
          },
          {
            id: "src-links",
            value: String(map.totalConnections),
            unit: "",
            title: "Local imports",
            subtitle: "Resolved module links",
            chart: <Link2 size={19} className="dim" />,
          },
        ]}
      />

      {/* Middleware pills */}
      <div className="techBlock">
        <div className="techBlockHead">
          <h4>
            Middleware · source order ({middleware.length})
            <MetricInfo label="Middleware order">
              Static app.use and router.use references. Conditional execution order is not verified at runtime.
            </MetricInfo>
          </h4>
        </div>
        {!middleware.length ? (
          <p className="auditEmpty">No supported middleware registrations recorded in scanned files.</p>
        ) : (
          <div className="srcChipList">
            {middleware.map((m, i) => (
              <button
                type="button"
                key={i}
                className="srcMwChip"
                onClick={() => openFile(m.file, m.line)}
              >
                <span className="srcMwName mono">{m.name}</span>
                <span className="srcMwRole">{roles.get(m.name) || "Handler"}</span>
                <small className="mono dim">
                  {m.file}:{m.line}
                </small>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Review notes */}
      {notes.length > 0 && (
        <div className="techBlock">
          <div className="techBlockHead">
            <h4>
              <AlertTriangle size={14} className="orange" style={{ verticalAlign: "-2px", marginRight: 6 }} />
              Review notes ({notes.length})
            </h4>
          </div>
          <div className="findingCardList">
            {notes.map((n, i) => (
              <button
                type="button"
                key={i}
                className="findingCard sev-medium"
                style={{ width: "100%", textAlign: "left", cursor: "pointer" }}
                onClick={() => openFile(n.file, n.line)}
              >
                <div className="findingCardHead">
                  <strong>{n.message}</strong>
                  <span className="mono dim" style={{ fontSize: 11 }}>
                    {n.file}:{n.line}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Module flow */}
      {linked.length > 0 && (
        <div className="techBlock">
          <div className="techBlockHead">
            <h4>Module flow ({linked.length} importing files)</h4>
            {linked.length > 10 && (
              <button
                type="button"
                className="textLink"
                style={{ fontSize: 12 }}
                onClick={() => setShowAllFlows((v) => !v)}
              >
                {showAllFlows ? "Show less" : `Show all (${linked.length})`}
              </button>
            )}
          </div>
          <div className="srcFlowGrid">
            {shownFlows.map((f) => (
              <div key={f.path} className="srcFlowRow">
                <button
                  type="button"
                  className="srcFlowFile mono"
                  onClick={() => openFile(f.path)}
                >
                  {f.path}
                </button>
                <ArrowRight size={13} className="orange" style={{ flexShrink: 0 }} />
                <span className="srcFlowTargets mono">{f.outgoing.join(", ")}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Declared packages */}
      {packages.length > 0 && (
        <div className="techBlock">
          <div className="techBlockHead wrap gap">
            <h4>
              <Package size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
              Declared packages ({packages.length})
            </h4>
            <div className="techSearch">
              <Search size={13} className="dim" />
              <input
                type="search"
                placeholder="Search package or role…"
                value={pkgQuery}
                onChange={(e) => {
                  setPkgQuery(e.target.value);
                  setShowAllPkgs(false);
                }}
              />
            </div>
          </div>
          <div className="techChipGrid">
            {shownPkgs.map((pkg, i) => (
              <a
                key={`${pkg.file}:${pkg.name}:${i}`}
                href={"https://www.npmjs.com/package/" + encodeURIComponent(pkg.name)}
                target="_blank"
                rel="noreferrer"
                className={"techPkgChip " + (pkg.dev ? "is-dev" : "is-prod")}
                title={`${pkg.name} ${pkg.version} — ${roles.get(pkg.name) || "Package"} (${pkg.file})`}
              >
                <span className="techPkgName">{pkg.name}</span>
                {pkg.version && <span className="techPkgVer mono">{pkg.version}</span>}
                {roles.has(pkg.name) && <span className="srcPkgHint">{roles.get(pkg.name)}</span>}
                <ExternalLink size={11} className="dim" style={{ flexShrink: 0 }} />
              </a>
            ))}
          </div>
          {filteredPkgs.length > 18 && (
            <div className="techExpandRow">
              <button
                type="button"
                className="btn small secondary"
                onClick={() => setShowAllPkgs((v) => !v)}
              >
                {showAllPkgs ? "Show compact view" : `Show all ${filteredPkgs.length} packages`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
