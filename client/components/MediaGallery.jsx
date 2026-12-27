"use client";
import { useMemo, useState } from "react";
import {
  Image as ImageIcon,
  FileText,
  Download,
  ExternalLink,
  Search,
  X,
  ZoomIn,
  ZoomOut,
  FolderOpen,
  Globe,
} from "lucide-react";

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|avif|ico|bmp)(\?.*)?$/i;
const PDF_EXT_RE = /\.pdf(\?.*)?$/i;

function fmtSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function routeGroupFromUrl(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length <= 1) return "/";
    return "/" + parts.slice(0, -1).join("/");
  } catch {
    return "/";
  }
}

function routeGroupFromPath(filePath) {
  const parts = String(filePath || "").split("/").filter(Boolean);
  if (parts.length <= 1) return "/";
  return parts.slice(0, -1).join("/");
}

export default function MediaGallery({
  network = [],
  repoFiles = [],
  deepImages = null,
  onOpenRepoFile = null,
}) {
  const [kind, setKind] = useState("all"); // all | image | pdf
  const [routeFilter, setRouteFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [lightbox, setLightbox] = useState(null);
  const [zoom, setZoom] = useState(1);

  const items = useMemo(() => {
    const seen = new Set();
    const list = [];

    // 1. Live captured images/PDFs from network waterfall
    for (const r of network) {
      const url = r.url || "";
      const mime = String(r.mimeType || "").toLowerCase();
      const isImg = mime.startsWith("image/") || IMAGE_EXT_RE.test(url);
      const isPdf = mime.includes("pdf") || PDF_EXT_RE.test(url);
      if (!isImg && !isPdf) continue;
      if (seen.has(url)) continue;
      seen.add(url);
      const name = url.split("?")[0].split("/").filter(Boolean).pop() || "media";
      list.push({
        id: "net:" + url,
        name,
        src: url,
        route: routeGroupFromUrl(url),
        source: "Live site",
        mediaType: isPdf ? "pdf" : "image",
        size: Number(r.transferSize ?? r.bytes) || 0,
        status: r.status || null,
        isRemote: true,
      });
    }

    // 2. Repository image/PDF files from Source Code explorer
    for (const f of repoFiles) {
      const p = f.path || "";
      const isImg = IMAGE_EXT_RE.test(p);
      const isPdf = PDF_EXT_RE.test(p);
      if (!isImg && !isPdf) continue;
      if (seen.has("repo:" + p)) continue;
      seen.add("repo:" + p);
      list.push({
        id: "repo:" + p,
        name: p.split("/").pop() || p,
        repoPath: p,
        src: f.dataUrl || "",
        route: routeGroupFromPath(p),
        source: "Source code",
        mediaType: isPdf ? "pdf" : "image",
        size: Number(f.size) || 0,
        isRemote: false,
      });
    }

    return list;
  }, [network, repoFiles]);

  const routes = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      map.set(it.route, (map.get(it.route) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (kind !== "all" && it.mediaType !== kind) return false;
      if (routeFilter !== "all" && it.route !== routeFilter) return false;
      if (q && !(it.name.toLowerCase().includes(q) || it.route.toLowerCase().includes(q))) return false;
      return true;
    });
  }, [items, kind, routeFilter, query]);

  const imgCount = items.filter((i) => i.mediaType === "image").length;
  const pdfCount = items.filter((i) => i.mediaType === "pdf").length;

  function triggerDownload(item) {
    if (!item.src) {
      if (item.repoPath && onOpenRepoFile) onOpenRepoFile(item.repoPath);
      return;
    }
    const a = document.createElement("a");
    a.href = item.src;
    a.download = item.name || "asset";
    a.target = "_blank";
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <section className="auditPanel mediaGalleryPanel">
      <div className="auditPanelHead wrap gap">
        <div>
          <h3>Media &amp; Images Gallery ({items.length})</h3>
          <p>
            Route-by-route images &amp; PDFs from live captures and repository source files.
            {deepImages?.total != null ? ` (${deepImages.total} DOM images detected)` : ""}
          </p>
        </div>
        <div className="row gap wrap">
          <div className="techSearch">
            <Search size={13} className="dim" />
            <input
              type="search"
              placeholder="Search image or route…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="mgKindPills" role="tablist" aria-label="Media type">
            {[
              ["all", `All (${items.length})`],
              ["image", `Images (${imgCount})`],
              ["pdf", `PDFs (${pdfCount})`],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={"pillBtn " + (kind === id ? "active" : "")}
                onClick={() => setKind(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {routes.length > 1 && (
        <div className="mgRoutePills" aria-label="Filter by route">
          <button
            type="button"
            className={"pillBtn " + (routeFilter === "all" ? "active" : "")}
            onClick={() => setRouteFilter("all")}
          >
            All routes
          </button>
          {routes.slice(0, 14).map(([rt, count]) => (
            <button
              key={rt}
              type="button"
              className={"pillBtn " + (routeFilter === rt ? "active" : "")}
              onClick={() => setRouteFilter(rt)}
              title={rt}
            >
              {rt} <span className="pillCount">{count}</span>
            </button>
          ))}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="mgEmpty">
          <ImageIcon size={24} className="dim" />
          <strong>No media assets found yet</strong>
          <p>
            Run a website analysis, capture network requests in DevTools, or connect a repository with image/PDF files.
          </p>
        </div>
      ) : (
        <div className="mgGrid">
          {filtered.map((item) => (
            <article key={item.id} className="mgCard">
              <button
                type="button"
                className="mgThumbBtn"
                onClick={() => {
                  if (item.repoPath && !item.src && onOpenRepoFile) {
                    onOpenRepoFile(item.repoPath);
                  } else {
                    setZoom(1);
                    setLightbox(item);
                  }
                }}
                title={item.repoPath || item.src}
              >
                {item.mediaType === "pdf" ? (
                  <div className="mgPdfTile">
                    <FileText size={28} className="orange" />
                    <span>PDF</span>
                  </div>
                ) : item.src ? (
                  <img src={item.src} alt={item.name} loading="lazy" />
                ) : (
                  <div className="mgPdfTile">
                    <ImageIcon size={26} className="dim" />
                    <span>Click to open</span>
                  </div>
                )}
              </button>
              <div className="mgCardBody">
                <strong title={item.name}>{item.name}</strong>
                <div className="mgMeta">
                  <span className="mgSourceBadge">
                    {item.isRemote ? <Globe size={10} /> : <FolderOpen size={10} />}
                    {item.route}
                  </span>
                  {item.size > 0 && <small>{fmtSize(item.size)}</small>}
                </div>
                <div className="mgActions">
                  <button
                    type="button"
                    className="mgActionBtn"
                    onClick={() => {
                      if (item.repoPath && !item.src && onOpenRepoFile) onOpenRepoFile(item.repoPath);
                      else {
                        setZoom(1);
                        setLightbox(item);
                      }
                    }}
                  >
                    {item.repoPath && !item.src ? "Open" : "Preview"}
                  </button>
                  <button
                    type="button"
                    className="mgActionBtn"
                    title="Download"
                    onClick={() => triggerDownload(item)}
                  >
                    <Download size={12} />
                  </button>
                  {item.src && /^https?:/.test(item.src) && (
                    <a
                      href={item.src}
                      target="_blank"
                      rel="noreferrer"
                      className="mgActionBtn"
                      title="Open in new tab"
                    >
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {lightbox && (
        <div
          className="mgLightbox"
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.name}
          onClick={() => setLightbox(null)}
        >
          <div className="mgLightboxCard" onClick={(e) => e.stopPropagation()}>
            <div className="mgLightboxHead">
              <div>
                <strong>{lightbox.name}</strong>
                <small className="dim">
                  {lightbox.route} · {lightbox.source}
                  {lightbox.size > 0 ? ` · ${fmtSize(lightbox.size)}` : ""}
                </small>
              </div>
              <div className="row gap">
                {lightbox.mediaType === "image" && (
                  <>
                    <button
                      type="button"
                      className="icon"
                      aria-label="Zoom out"
                      onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                    >
                      <ZoomOut size={15} />
                    </button>
                    <span className="mono dim" style={{ fontSize: 11 }}>{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      className="icon"
                      aria-label="Zoom in"
                      onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                    >
                      <ZoomIn size={15} />
                    </button>
                  </>
                )}
                <button type="button" className="btn small secondary" onClick={() => triggerDownload(lightbox)}>
                  <Download size={13} /> Download
                </button>
                <button type="button" className="icon" aria-label="Close preview" onClick={() => setLightbox(null)}>
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="mgLightboxStage">
              {lightbox.mediaType === "pdf" ? (
                <iframe title={lightbox.name} src={lightbox.src} className="mgPdfFrame" />
              ) : (
                <img
                  src={lightbox.src}
                  alt={lightbox.name}
                  style={{ transform: `scale(${zoom})`, transition: "transform 160ms ease" }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
