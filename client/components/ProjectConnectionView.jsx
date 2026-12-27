"use client";
import { useState, useEffect, useCallback } from "react";
import { PlugZap, KeyRound, Copy, Check, RefreshCw, Activity } from "lucide-react";
import { api } from "../lib/api.mjs";

const STATUS_CLASS = {
  "Receiving Telemetry": "ok",
  Connected: "ok",
  "Awaiting First Signal": "warn",
  "Connection Lost": "bad",
  "Configuration Error": "bad",
  "Not Connected": "warn",
};

const FRAMEWORKS = [
  ["nextjs", "Next.js (App Router)"],
  ["react", "React (Vite / SPA)"],
  ["express", "Express.js"],
  ["node", "Node.js"],
  ["generic", "JavaScript / Web App"],
];

export default function ProjectConnectionView({ project }) {
  const [connInfo, setConnInfo] = useState(null);
  const [events, setEvents] = useState([]);
  const [framework, setFramework] = useState("nextjs");
  const [prompt, setPrompt] = useState("");
  const [temporary,setTemporary]=useState(false);
  const [newToken, setNewToken] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const loadState = useCallback(async () => {
    if (project.localOnly) return;
    setError("");
    try {
      const [c, t] = await Promise.all([
        api(`projects/${project.id}/connection`),
        api(`projects/${project.id}/telemetry`),
      ]);
      setConnInfo(c);
      setEvents(t.events || []);
    } catch (e) {
      setError(e.message);
    }
  }, [project.id, project.localOnly]);

  const refreshPrompt = useCallback(
    async (fw) => {
      if (project.localOnly) return;
      try {
        const res = await api(`projects/${project.id}/connection/prompt`, { framework: fw });
        setPrompt(res.prompt || "");
      } catch {}
    },
    [project.id, project.localOnly],
  );

  useEffect(() => {
    loadState();
    const timer=setInterval(()=>{if(!document.hidden) loadState();},60000);
    return ()=>clearInterval(timer);
  }, [loadState]);
  useEffect(()=>{setPrompt("");refreshPrompt(framework);},[refreshPrompt,framework]);
  useEffect(()=>{
    if(!newToken) return;
    const timer=setTimeout(()=>setNewToken(""),60000);
    const clear=()=>{if(document.hidden)setNewToken("")};
    document.addEventListener("visibilitychange",clear);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",clear)};
  },[newToken]);

  async function generateToken() {
    if (c.configured && !window.confirm("Replace the current key? Existing senders will stop reporting until you update them.")) return;
    setNewToken("");
    setBusy("token");
    setError("");
    try {
      const res = await api(`projects/${project.id}/connection/token`, { framework, temporary });
      setNewToken(res.token || "");
      setConnInfo((prev) => ({ ...prev, connection: res.connection }));
      setPrompt(res.prompt || "");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function copy(text, tag) {
    try { await navigator.clipboard.writeText(text); }
    catch { setError("Clipboard unavailable. Allow clipboard access and retry."); return; }
    if(tag==="token")setNewToken("");
    setCopiedKey(tag);
    setTimeout(() => setCopiedKey(""), 1600);
  }

  if (project.localOnly) {
    return (
      <div className="surface pad flow">
        <h3>Project Connection Unavailable for Standalone Folder</h3>
        <p className="hint">
          Save this folder as a persistent project first to generate an authenticated telemetry key and monitor live signals.
        </p>
      </div>
    );
  }

  const c = connInfo?.connection || { status: "Not Connected", configured: false, eventCount: 0 };

  return (
    <div className="flow">
      <section className="surface pad flow">
        <div className="row spread wrap gap">
          <div>
            <h3 className="row gap"><PlugZap size={16} className="orange" /> Monitoring SDK Connection</h3>
            <p className="hint" style={{ marginTop: 4 }}>
              Connecting an authorized app unlocks real runtime errors, API latency, request counts, and heartbeat health beyond public URL inspection.
            </p>
          </div>
          <div className="row gap">
            <span className={"statusPill " + (STATUS_CLASS[c.status] || "warn")}>
              {c.status}
            </span>
            <button type="button" className="icon" onClick={loadState} title="Refresh status" aria-label="Refresh status">
              <RefreshCw size={14} />
            </button>
          </div>
        </div>

        <div className="seoEvidenceGrid">
          <div><strong>1 · Generate</strong><small>Copy once to your server environment. Only a keyed digest is stored for verification.</small></div>
          <div><strong>2 · Verify</strong><small>Send a heartbeat from your backend. Check the last signal below.</small></div>
          <div><strong>3 · Rotate</strong><small>Rotation invalidates the previous key immediately. Update all senders.</small></div>
        </div>
        <div className="kvGrid mono">
          <div><span>Connection Status</span><strong>{c.status}</strong></div>
          <div><span>Token Prefix</span><strong>{c.tokenPrefix ? `${c.tokenPrefix}…` : "Not generated"}</strong></div>
          <div><span>SDK Version</span><strong>{c.sdkVersion || connInfo?.sdkVersion || "—"}</strong></div>
          <div><span>Environment</span><strong>{c.env || project.envType || "production"}</strong></div>
          <div><span>Received Events</span><strong>{c.eventCount || 0}</strong></div>
          <div><span>Last Received Signal</span><strong>{c.lastSignal ? new Date(c.lastSignal).toLocaleString() : "Never"}</strong></div>
        </div>

        <div className="row gap wrap">
          <label className="miniCheck"><input type="checkbox" checked={temporary} onChange={e=>setTemporary(e.target.checked)}/> Temporary key · 1 hour (MongoDB)</label>
          {c.expiresAt && <small>Expires {new Date(c.expiresAt).toLocaleString()}</small>}
          <button type="button" className="btn small" disabled={busy === "token"} onClick={generateToken}>
            <KeyRound size={14} /> {c.configured ? "Rotate Telemetry Key" : "Generate Telemetry Key"}
          </button>
          <span className="hint" style={{ margin: 0 }}>
            Generating a key never marks the project Connected — status updates only after an authenticated heartbeat arrives.
          </span>
        </div>

        {newToken && (
          <div className="alert flow">
            <strong>Copy now. Display clears in 60 seconds. Key expires at the time shown above or on rotation.</strong>
            <div className="snippet" style={{ marginTop: 6 }}>
              <code>••••••••{newToken.slice(-4)}</code><button type="button" className="btn small secondary" onClick={()=>setNewToken("")}>Hide</button>
              <button type="button" className="icon" onClick={() => copy(newToken, "token")} aria-label="Copy token">
                {copiedKey === "token" ? <Check size={14} /> : <Copy size={14} />}
              </button>
            </div>
          </div>
        )}

        {copiedKey==="token" && <p role="status">Key copied. Store it privately.</p>}
        {error && <div className="alert">{error}</div>}
      </section>

      <section className="surface pad flow">
        <div className="row spread wrap gap">
          <div>
            <h3>Connect your application</h3>
            <p className="hint">Give this prompt to Antigravity, VS Code, Cursor, or Codex to integrate the SDK safely.</p>
          </div>
          <div className="row gap">
            <select
              value={framework}
              onChange={(e) => setFramework(e.target.value)}
              style={{ width: 210 }}
              aria-label="Target framework"
            >
              {FRAMEWORKS.map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
            <button type="button" className="btn small secondary" disabled={!prompt} onClick={() => copy(prompt, "prompt")}>
              {copiedKey === "prompt" ? <Check size={14} /> : <Copy size={14} />}
              {copiedKey === "prompt" ? "Copied" : "Copy Prompt"}
            </button>
          </div>
        </div>
        <div className="seoEvidenceGrid">
          <div><strong>1 · Configure</strong><p>Copy the prompt into your coding assistant. Store the key in your server environment.</p></div>
          <div><strong>2 · Connect</strong><p>Deploy the integration and send an authenticated heartbeat.</p></div>
          <div><strong>3 · Verify</strong><p>Confirm the last signal, then use your app to send a real event.</p></div>
        </div>
      </section>

      <section className="surface pad flow">
        <h3 className="row gap"><Activity size={15} className="orange" /> Telemetry · refreshes every minute ({events.length})</h3>
        {events.length ? (
          <div className="tableWrap">
            <table>
              <thead>
                <tr><th>Time</th><th>Kind</th><th>Route</th><th>Status</th><th>ms</th><th>Message</th></tr>
              </thead>
              <tbody>
                {events.slice(0, 30).map((ev, i) => (
                  <tr key={i} className="mono" style={{ fontSize: 11 }}>
                    <td>{new Date(ev.created).toLocaleTimeString()}</td>
                    <td className={ev.kind === "error" || ev.kind === "rejection" ? "orange" : ""}>{ev.kind}</td>
                    <td>{ev.route || "—"}</td>
                    <td>{ev.status ?? "—"}</td>
                    <td>{ev.ms ?? "—"}</td>
                    <td>{ev.message || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="flatEmpty"><strong>No events received</strong> · Check now tests uptime separately. Send a heartbeat to <code>/api/ingest/heartbeat</code> with header <code>X-WingOS-Key</code> to verify connection.
          </p>
        )}
      </section>
    </div>
  );
}
