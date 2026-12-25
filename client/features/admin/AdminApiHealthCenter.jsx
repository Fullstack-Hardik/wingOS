"use client";
import { useEffect, useState } from "react";
import { ShieldAlert, RefreshCw, Loader2 } from "lucide-react";
import { api } from "../../lib/api.mjs";

const STATUS_CLASS = {
  Operational: "ok",
  Degraded: "warn",
  "Rate Limited": "warn",
  "Quota Exhausted": "bad",
  "Authentication Failed": "bad",
  Unavailable: "bad",
  "Not Configured": "neutral",
  "Not Checked": "neutral",
};

export default function AdminApiHealthCenter() {
  const [providers, setProviders] = useState([]);
  const [dbMode, setDbMode] = useState("");
  const [checking, setChecking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    setError("");
    try {
      const res = await api("admin/api-health");
      setProviders(res.providers || []);
      setDbMode(res.dbMode || "");
    } catch (e) {
      setError(e.message || "Admin API Health Center unavailable.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function checkOne(id) {
    setChecking(id);
    setError("");
    setNotice("");
    try {
      const res = await api(`admin/api-health/${id}/check`, {});
      setProviders(res.providers || []);
      setNotice(`${id}: ${res.result?.status} — ${res.result?.message || ""}`);
    } catch (e) {
      setError(e.message);
    } finally {
      setChecking("");
    }
  }

  async function checkAll() {
    setChecking("all");
    setError("");
    setNotice("");
    for (const p of providers) {
      if (!p.configured) continue;
      try {
        const res = await api(`admin/api-health/${p.id}/check`, {});
        setProviders(res.providers || []);
      } catch {}
    }
    setChecking("");
    setNotice("Completed live health probes for all configured integrations.");
  }

  return (
    <section className="surface pad flow">
      <div className="row spread wrap gap">
        <div>
          <h3 className="row gap">
            <ShieldAlert size={16} className="orange" /> Admin API Health Center (Private)
          </h3>
          <p className="hint" style={{ marginTop: 2 }}>
            Restricted to authorized administrators (<code>ADMIN_EMAILS</code>). Secret keys and tokens are never returned or logged. DB mode: <code>{dbMode || "—"}</code>
          </p>
        </div>
        <div className="row gap">
          <button type="button" className="btn small secondary" onClick={load}>
            Refresh
          </button>
          <button type="button" className="btn small" disabled={Boolean(checking)} onClick={checkAll}>
            {checking === "all" ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />}
            Check All
          </button>
        </div>
      </div>

      {error && <div className="alert" role="alert">{error}</div>}
      {notice && <div className="busyBar" role="status">{notice}</div>}

      <div className="netTableWrap">
        <table className="netTable mono">
          <thead>
            <tr>
              <th>Provider / Service</th>
              <th>Status</th>
              <th>Config</th>
              <th>Reqs / Errs</th>
              <th>Avg ms</th>
              <th>Rate / Quota</th>
              <th>Latest Error</th>
              <th>Probe</th>
            </tr>
          </thead>
          <tbody>
            {providers.map((p) => (
              <tr key={p.id}>
                <td>
                  <strong>{p.provider}</strong>
                  <div className="dim" style={{ fontSize: 10 }}>{p.service}</div>
                </td>
                <td>
                  <span className={"statusPill " + (STATUS_CLASS[p.status] || "neutral")}>
                    {p.status}
                  </span>
                </td>
                <td className="dim" style={{ maxWidth: 200, fontSize: 10 }}>
                  {p.configNote}
                </td>
                <td>{p.requests} / {p.errors}</td>
                <td>{p.avgLatencyMs != null ? `${p.avgLatencyMs}ms` : "—"}</td>
                <td style={{ fontSize: 10 }}>
                  {p.rateLimit
                    ? `${p.rateLimit.remaining ?? "?"}/${p.rateLimit.limit ?? "?"}${p.rateLimit.retryAfter ? ` retry:${p.rateLimit.retryAfter}s` : ""}`
                    : "Not exposed"}
                </td>
                <td style={{ maxWidth: 230, fontSize: 10, color: p.latestError ? "#ef4444" : "var(--dim)" }}>
                  {p.latestError || "—"}
                </td>
                <td>
                  <button
                    type="button"
                    className="btn small secondary"
                    disabled={Boolean(checking) || !p.configured}
                    onClick={() => checkOne(p.id)}
                  >
                    {checking === p.id ? <Loader2 size={12} className="spin" /> : "Check"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
