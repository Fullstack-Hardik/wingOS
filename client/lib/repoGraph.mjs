// Full Repository File Inventory & Mindmap Graph Builder.
// Builds an Overview hub + folder category nodes + EVERY repository file with:
//   - Purpose ("kis liye hai")
//   - Summary ("kya karti hai")
//   - Incoming & Outgoing Connections ("kaha kaha connected hai")

function fileCategory(pathStr) {
  const p = String(pathStr || "").toLowerCase();
  if (/(^|\/)(test|tests|__tests__|spec)\/|\.(test|spec)\.[a-z]+$/.test(p)) return "Tests";
  if (/(\.md$|\.txt$|readme|license|docs\/)/.test(p)) return "Docs";
  if (/(package\.json|tsconfig|jsconfig|next\.config|vite\.config|vercel\.json|\.env|dockerfile|render\.yaml|gitignore|eslint|prettier)/.test(p)) return "Config & Build";
  if (/(\.css$|\.scss$|\.svg$|\.png$|\.webp$|\.jpg$|\.ico$|public\/)/.test(p)) return "Styles & Assets";
  if (/(^|\/)(api|server|backend|routes?|controllers?|middleware)\//.test(p) || /route\.(js|ts|jsx|tsx)$/.test(p)) return "Backend & API";
  if (/(^|\/)(pages|app)\//.test(p) && /(page|layout|loading|error|proxy|middleware)\.(js|jsx|ts|tsx)$/.test(p)) return "Pages & Routing";
  if (/(^|\/)(components|ui|widgets|views)\//.test(p)) return "UI Components";
  if (/(^|\/)(lib|utils|helpers|hooks|services|store|context)\//.test(p)) return "Utilities & Logic";
  return "Core Modules";
}

function inferPurpose(pathStr, category, routes = []) {
  const p = pathStr.toLowerCase();
  const base = pathStr.split("/").pop() || pathStr;
  if (routes.length > 0) return `Defines ${routes.length} HTTP/API route handler${routes.length === 1 ? "" : "s"} (${routes.slice(0, 2).map((r) => `${r.method} ${r.path}`).join(", ")}).`;
  if (base === "package.json") return "Declares project dependencies, scripts, engines, and package metadata.";
  if (/^readme\.md$/i.test(base)) return "Primary project documentation, setup instructions, and architecture guide.";
  if (/next\.config/.test(base)) return "Configures Next.js routing, API rewrites, redirects, and security headers.";
  if (/vercel\.json/.test(base)) return "Deployment settings for Vercel build and output directories.";
  if (/proxy\.(js|ts)|middleware\.(js|ts)/.test(base)) return "Request middleware handling auth guards, redirects, or CSP security headers.";
  if (/layout\.(js|jsx|ts|tsx)$/.test(p)) return "Shared root/nested layout wrapping child routes with theme, fonts, and providers.";
  if (/page\.(js|jsx|ts|tsx)$/.test(p)) return "Renders a navigable application route/page view.";
  if (/globals?\.css$/i.test(base)) return "Global stylesheet containing design tokens, dark/light themes, and layout rules.";
  if (/db\.(js|mjs|ts)$/.test(base)) return "Database connection adapter, schema/indexes, auth setup, and CRUD helpers.";
  if (/net-guard|ssrf/.test(base)) return "Security guard validating outbound URLs and blocking private/metadata IPs.";
  if (/integrations?\.(js|mjs|ts)$/.test(base)) return "Connects backend to external APIs, AI models, GitHub, and data providers.";
  if (/browser/.test(base)) return "Manages headless Chromium / Playwright browsing or fullscreen browser UI.";
  if (/youtube/.test(base)) return "Handles YouTube search, playback queue, and video utilities.";
  if (/outcomes?|findings?/.test(base)) return "Transforms raw telemetry into prioritized, actionable findings and repair prompts.";
  if (/chart|waterfall|flow|mindmap/.test(base)) return "Interactive data visualization or diagram component.";
  if (/test\.(js|mjs|ts)$/.test(p)) return "Automated unit or integration test suite verifying reliability.";
  if (/\.svg$|\.webp$|\.png$|\.jpg$/.test(p)) return "Static visual/brand media asset.";
  if (category === "UI Components") return "Reusable interactive UI component.";
  if (category === "Backend & API") return "Server-side API handler or backend service module.";
  if (category === "Utilities & Logic") return "Shared helper functions, client API wrapper, or analysis logic.";
  if (category === "Config & Build") return "Build, environment, or deployment configuration file.";
  return `Repository file inside ${pathStr.includes("/") ? pathStr.split("/").slice(0, -1).join("/") : "root"}.`;
}

function resolveImportPath(fromPath, importTarget, allPathSet) {
  if (!importTarget.startsWith(".")) return null;
  const fromParts = fromPath.split("/").slice(0, -1);
  const tgtParts = importTarget.split("/");
  const combined = [...fromParts];
  for (const part of tgtParts) {
    if (part === ".") continue;
    if (part === "..") combined.pop();
    else combined.push(part);
  }
  const base = combined.join("/");
  const candidates = [
    base,
    `${base}.js`,
    `${base}.jsx`,
    `${base}.mjs`,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.css`,
    `${base}/index.js`,
    `${base}/index.jsx`,
    `${base}/index.mjs`,
    `${base}/index.ts`,
    `${base}/index.tsx`,
  ];
  for (const c of candidates) {
    if (allPathSet.has(c)) return c;
  }
  return null;
}

/**
 * Builds the complete enriched file inventory + React Flow compatible overview/category/file graph.
 */
export function buildFullRepoMap({ repoName = "Repository", treeFiles = [], code = {}, localFiles = [] }) {
  const pathSet = new Set(code?.paths || []);
  const sizeMap = new Map();

  for (const f of treeFiles || []) {
    if (!f?.path) continue;
    pathSet.add(f.path);
    sizeMap.set(f.path, f.size || 0);
  }
  for (const f of localFiles || []) {
    const p = f.webkitRelativePath || f.path || f.name;
    if (!p) continue;
    const clean = p.replace(/^[^/]+\//, "");
    pathSet.add(clean);
    sizeMap.set(clean, f.size || 0);
  }
  // Ensure any file present in code routes/imports/notes is represented even if tree wasn't fetched separately
  for (const r of code?.routes || []) if (r.file) pathSet.add(r.file);
  for (const n of code?.notes || []) if (n.file) pathSet.add(n.file);
  for (const imp of code?.imports || []) if (imp.from) pathSet.add(imp.from);
  for (const pkg of code?.packages || []) if (pkg.file) pathSet.add(pkg.file);

  const allPaths = [...pathSet].sort((a, b) => a.localeCompare(b));
  const routesByFile = new Map();
  for (const r of code?.routes || []) {
    const list = routesByFile.get(r.file) || [];
    list.push(r);
    routesByFile.set(r.file, list);
  }
  const notesByFile = new Map();
  for (const n of code?.notes || []) {
    const list = notesByFile.get(n.file) || [];
    list.push(n);
    notesByFile.set(n.file, list);
  }

  const outgoingMap = new Map();
  const incomingMap = new Map();
  const externalImportsMap = new Map();

  for (const imp of code?.imports || []) {
    const resolved = resolveImportPath(imp.from, imp.target, pathSet);
    if (resolved) {
      if (!outgoingMap.has(imp.from)) outgoingMap.set(imp.from, new Set());
      outgoingMap.get(imp.from).add(resolved);
      if (!incomingMap.has(resolved)) incomingMap.set(resolved, new Set());
      incomingMap.get(resolved).add(imp.from);
    } else if (imp.target && !imp.target.startsWith(".")) {
      if (!externalImportsMap.has(imp.from)) externalImportsMap.set(imp.from, new Set());
      externalImportsMap.get(imp.from).add(imp.target);
    }
  }

  const files = allPaths.map((p) => {
    const parts = p.split("/");
    const name = parts.pop();
    const folder = parts.join("/") || "(root)";
    const category = fileCategory(p);
    const routes = routesByFile.get(p) || [];
    const notes = notesByFile.get(p) || [];
    const outgoing = [...(outgoingMap.get(p) || [])];
    const incoming = [...(incomingMap.get(p) || [])];
    const externalImports = [...(externalImportsMap.get(p) || [])].slice(0, 12);
    const purpose = inferPurpose(p, category, routes);

    const summaryParts = [];
    if (routes.length) summaryParts.push(`${routes.length} routes`);
    if (outgoing.length) summaryParts.push(`imports ${outgoing.length} local file${outgoing.length === 1 ? "" : "s"}`);
    if (incoming.length) summaryParts.push(`used by ${incoming.length} file${incoming.length === 1 ? "" : "s"}`);
    if (externalImports.length) summaryParts.push(`uses ${externalImports.slice(0, 3).join(", ")}`);
    if (notes.length) summaryParts.push(`${notes.length} diagnostic note${notes.length === 1 ? "" : "s"}`);
    const summary = summaryParts.length
      ? summaryParts.join(" · ")
      : `Size ${sizeMap.get(p) ? `${(sizeMap.get(p) / 1024).toFixed(1)} KB` : "unknown"} · Open in CodeMirror viewer to inspect source.`;

    return {
      id: `file:${p}`,
      path: p,
      name,
      folder,
      category,
      size: sizeMap.get(p) || 0,
      routes,
      notes,
      outgoing,
      incoming,
      externalImports,
      purpose,
      summary,
    };
  });

  // Group files cleanly by category for structured mindmap layout
  const categories = new Map();
  for (const f of files) {
    const list = categories.get(f.category) || [];
    list.push(f);
    categories.set(f.category, list);
  }

  return {
    repoName,
    totalFiles: files.length,
    totalRoutes: code?.routes?.length || 0,
    totalPackages: code?.packages?.length || 0,
    totalConnections: files.reduce((s, f) => s + f.outgoing.length, 0),
    categories: [...categories.entries()].map(([name, list]) => ({ name, files: list })),
    files,
  };
}
