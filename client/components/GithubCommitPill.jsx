"use client";
import { useEffect, useState } from "react";
import { api } from "../lib/api.mjs";

function formatRelative(iso) {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric" });
}

export function GitHubLogo({ size = 13 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path d="M12 .5C5.648.5.5 5.648.5 12c0 5.084 3.292 9.395 7.86 10.916.575.106.785-.25.785-.555 0-.273-.01-1.003-.015-1.97-3.197.694-3.872-1.54-3.872-1.54-.523-1.328-1.277-1.682-1.277-1.682-1.044-.714.079-.7.079-.7 1.154.081 1.762 1.186 1.762 1.186 1.026 1.758 2.692 1.25 3.347.956.104-.743.402-1.25.73-1.537-2.552-.29-5.236-1.276-5.236-5.679 0-1.254.448-2.28 1.183-3.084-.118-.29-.513-1.458.112-3.04 0 0 .965-.309 3.162 1.178a11.02 11.02 0 0 1 2.88-.387c.977.004 1.962.132 2.88.387 2.195-1.487 3.159-1.178 3.159-1.178.627 1.582.232 2.75.114 3.04.737.804 1.182 1.83 1.182 3.084 0 4.414-2.689 5.386-5.249 5.67.413.356.78 1.058.78 2.132 0 1.539-.014 2.78-.014 3.158 0 .308.207.667.79.554C20.21 21.392 23.5 17.082 23.5 12 23.5 5.648 18.352.5 12 .5Z" />
    </svg>
  );
}

const cache = new Map();
const inflight = new Map();

function fetchCommit(repo = "", ref = "") {
  const cleanRepo = String(repo || "").trim();
  const cleanRef = String(ref || "").trim();
  const key = `${cleanRepo || "__wingos__"}@${cleanRef || "HEAD"}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.fetchedAt < 90_000) {
    return Promise.resolve(hit.data);
  }
  if (inflight.has(key)) return inflight.get(key);

  const qs = new URLSearchParams();
  if (cleanRepo) qs.set("repo", cleanRepo);
  if (cleanRef && cleanRef !== "HEAD") qs.set("ref", cleanRef);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  const endpoint = cleanRepo ? `github/latest-commit${query}` : `meta/latest-commit${query}`;
  const fallbackRepo = cleanRepo || "Fullstack-Hardik/wingOS";

  const p = api(endpoint)
    .then((data) => {
      if (!data?.shortSha) throw new Error("Empty commit payload");
      cache.set(key, { data, fetchedAt: Date.now() });
      return data;
    })
    .catch(async () => {
      if (cleanRepo) {
        try {
          const pub = await api(`meta/latest-commit${query}`);
          if (pub?.shortSha) {
            cache.set(key, { data: pub, fetchedAt: Date.now() });
            return pub;
          }
        } catch {}
      }
      try {
        const res = await fetch(
          `https://api.github.com/repos/${fallbackRepo}/commits${cleanRef && cleanRef !== "HEAD" ? `?sha=${encodeURIComponent(cleanRef)}&per_page=1` : "?per_page=1"}`,
          { headers: { Accept: "application/vnd.github+json" } },
        );
        if (res.ok) {
          const rows = await res.json();
          const c = rows?.[0];
          if (c?.sha) {
            const data = {
              repo: fallbackRepo,
              sha: c.sha,
              shortSha: c.sha.slice(0, 7),
              message: String(c.commit?.message || "Latest update").split("\n")[0].slice(0, 140),
              date: c.commit?.author?.date || c.commit?.committer?.date || null,
              author: c.commit?.author?.name || c.author?.login || "",
              url: c.html_url || `https://github.com/${fallbackRepo}/commit/${c.sha}`,
              source: "github",
            };
            cache.set(key, { data, fetchedAt: Date.now() });
            return data;
          }
        }
      } catch {}
      return {
        repo: fallbackRepo,
        shortSha: cleanRepo ? cleanRepo.split("/")[1]?.slice(0, 7) || "repo" : "github",
        message: `View ${fallbackRepo} on GitHub`,
        date: null,
        url: `https://github.com/${fallbackRepo}`,
      };
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, p);
  return p;
}

export default function GithubCommitPill({
  repo = "",
  refName = "",
  commitSha = "",
  compact = false,
  className = "",
  children = null,
}) {
  const [commit, setCommit] = useState(null);

  useEffect(() => {
    let alive = true;
    fetchCommit(repo, refName).then((c) => {
      if (alive) setCommit(c);
    });
    return () => {
      alive = false;
    };
  }, [repo, refName, commitSha]);

  const fallbackRepo = repo || "Fullstack-Hardik/wingOS";
  const displaySha = commitSha && repo ? commitSha.slice(0, 7) : commit?.shortSha || "main";
  const url =
    commit?.url ||
    (commitSha && repo ? `https://github.com/${repo}/commit/${commitSha}` : `https://github.com/${fallbackRepo}`);
  const age = formatRelative(commit?.date);
  const title = commit?.message
    ? `${fallbackRepo} · ${commit.message}${commit.author ? ` · ${commit.author}` : ""}${age ? ` (${age})` : ""}`
    : `View ${fallbackRepo} on GitHub`;

  if (children) {
    return (
      <div className={`ghCommitBar ${className}`}>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="ghCommitLink"
          title={title}
          aria-label={title}
        >
          <GitHubLogo size={13} />
          <span className="ghCommitDot" aria-hidden="true" />
          <span className="ghCommitSha">{displaySha}</span>
          {!compact && commit?.message && <span className="ghCommitMsg">{commit.message}</span>}
          {age && <span className="ghCommitAge">{age}</span>}
        </a>
        <span className="ghCommitSep" aria-hidden="true" />
        <div className="ghCommitSync">{children}</div>
      </div>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`ghCommitPill ${compact ? "is-compact" : ""} ${className}`}
      title={title}
      aria-label={title}
    >
      <GitHubLogo size={13} />
      <span className="ghCommitDot" aria-hidden="true" />
      <span className="ghCommitSha">{displaySha}</span>
      {!compact && commit?.message && <span className="ghCommitMsg">{commit.message}</span>}
      {age && <span className="ghCommitAge">{age}</span>}
    </a>
  );
}
