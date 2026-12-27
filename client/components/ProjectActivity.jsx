"use client";
import { Globe, GitBranch, Clock } from "lucide-react";
import { useEffect, useState } from "react";

export function scopeFor(user, project) {
  return JSON.stringify([user?.id, project.id, project.repo || "", project.url || ""]);
}

export default function ProjectActivity({ user, project, compact = false }) {
  const scope = scopeFor(user, project);
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const key = "wingos_api_history_v2:" + scope;
    function read() {
      try {
        const items = JSON.parse(localStorage.getItem(key) || "[]");
        setRows(Array.isArray(items) ? items : []);
      } catch {
        setRows([]);
      }
    }
    read();
    window.addEventListener("storage", read);
    return () => window.removeEventListener("storage", read);
  }, [scope]);
  const latest = rows[0];
  const last = Math.max(Number(project.updated) || 0, latest?.at || 0);
  const times = rows.filter((row) => Number.isFinite(row.ms)).reverse();
  const peak = Math.max(1, ...times.map((row) => row.ms));
  const completed = rows.filter((r) => r.status >= 200 && r.status < 300).length;
  return (
    <span className="projectActivity">
      {!compact && project.url && (
        <small className="projectDetail">
          <Globe size={13} />
          {project.url.replace(/^https?:\/\//, "")}
        </small>
      )}
      {!compact && project.repo && (
        <small className="projectDetail">
          <GitBranch size={13} />
          {project.repo}
        </small>
      )}
      <small className="projectDetail">
        <Clock size={13} />
        {project.localOnly ? "Local folder" : "Saved"}
        {last
          ? " · Last activity " +
            new Date(last).toLocaleString([], {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })
          : ""}
      </small>
      {latest && (
        <small>
          Last request · {latest.method} {latest.status ? "HTTP " + latest.status : latest.reason}{" "}
          {latest.ms != null ? " · " + latest.ms + " ms" : ""}
        </small>
      )}
      {!compact && latest && (
        <>
          <span className="projectTotals">
            {[
              ["Runs", rows.length],
              ["HTTP 2xx", completed],
              ["Other", rows.length - completed],
            ].map(([name, n]) => (
              <span key={name}>
                <small>{name}</small>
                <strong>{n}</strong>
              </span>
            ))}
          </span>
          <small>Recent activity on this device · response time in ms</small>
          {times.length > 0 && (
            <span
              className="projectTiming"
              role="img"
              aria-label={"Response times, oldest first. Peak " + peak + " milliseconds"}
            >
              {times.map((r) => (
                <i
                  key={r.id}
                  title={r.method + " " + r.status + " · " + r.ms + " ms"}
                  style={{
                    height: Math.max(6, (r.ms / peak) * 100) + "%",
                    background: r.status >= 400 ? "#ef726c" : "#28b594",
                  }}
                />
              ))}
            </span>
          )}
        </>
      )}
    </span>
  );
}
