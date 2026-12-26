"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Play,
  Square,
  ShieldCheck,
  Download,
  Printer,
  Sparkles,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Cpu,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { api } from "../../lib/api.mjs";

const MODES = [
  { id: "light", label: "Light Traffic (Baseline)" },
  { id: "concurrent", label: "Concurrent Browser" },
  { id: "gradual", label: "Gradual Load (Ramp-up)" },
  { id: "endurance", label: "Endurance" },
  { id: "journey", label: "User Journey" },
  { id: "hybrid-k6", label: "Hybrid (k6 + Browser)" },
];

export default function TrafficTestingWorkspace({ project }) {
  const [capacity, setCapacity] = useState(null);
  const [verifiedTargets, setVerifiedTargets] = useState([]);
  const [tests, setTests] = useState([]);
  const [selectedTest, setSelectedTest] = useState(null);
  const [report, setReport] = useState(null);
  const [live, setLive] = useState(null);
  const [liveHistory, setLiveHistory] = useState([]);

  // Verification form
  const [verifyUrl, setVerifyUrl] = useState(project?.url || "");
  const [verifyMethod, setVerifyMethod] = useState("http");
  const [localRunner, setLocalRunner] = useState(false);
  const [published, setPublished] = useState(false);
  function resetProof() {
    setPublished(false);
    setPendingToken("");
    setVerifyInstructions(null);
    setError("");
    setNotice("");
  }
  const [pendingToken, setPendingToken] = useState("");
  const [verifyInstructions, setVerifyInstructions] = useState(null);

  // Test Config
  const [name, setName] = useState("Baseline Browser Load");
  const [targetUrl, setTargetUrl] = useState(project?.url || "");
  const [mode, setMode] = useState("light");
  const [concurrency, setConcurrency] = useState(2);
  const [plannedSessions, setPlannedSessions] = useState(3);
  const [durationSec, setDurationSec] = useState(25);
  const [rampUpSec, setRampUpSec] = useState(5);
  const [navTimeoutMs, setNavTimeoutMs] = useState(15000);
  const [deviceProfile, setDeviceProfile] = useState("desktop");
  const [cacheEnabled, setCacheEnabled] = useState(false);
  const [allowThirdParty, setAllowThirdParty] = useState(false);
  const [captureScreenshots, setCaptureScreenshots] = useState(true);
  const [protocolVus, setProtocolVus] = useState(0);
  const [maxErrorRatePct, setMaxErrorRatePct] = useState(40);
  const [journey, setJourney] = useState([]);

  // AI Integration
  const [aiPlan, setAiPlan] = useState(null);
  const [aiAnalysis, setAiAnalysis] = useState(null);

  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const sseRef = useRef(null);

  const loadAll = useCallback(async () => {
    if (!project?.id || project.localOnly) return;
    try {
      const [cap, vt, tl] = await Promise.all([
        api("traffic/capacity"),
        api(`traffic/verify-target?projectId=${project.id}`),
        api(`traffic/tests?projectId=${project.id}`),
      ]);
      setCapacity(cap);
      setLocalRunner(vt.localRunnerAvailable === true);
      setVerifiedTargets(vt.targets || []);
      setTests(tl.tests || []);
    } catch (e) {
      setError(e.message);
    }
  }, [project?.id, project?.localOnly]);

  useEffect(() => {
    loadAll();
    return () => sseRef.current?.close();
  }, [loadAll]);

  function openLiveStream(testId) {
    sseRef.current?.close();
    setLiveHistory([]);
    const es = new EventSource(`/api/traffic/tests/${testId}/metrics?stream=1`, { withCredentials: true });
    sseRef.current = es;
    es.onmessage = (ev) => {
      try {
        const snap = JSON.parse(ev.data);
        setLive(snap);
        setLiveHistory((h) => [
          ...h.slice(-90),
          {
            t: `${snap.elapsedSec}s`,
            active: snap.activeSessions,
            avgMs: snap.avgLoadMs,
            errPct: snap.httpErrorRatePct,
            cpu: snap.workerCpuPct,
            ram: snap.workerRamMb,
          },
        ]);
        if (["COMPLETED", "FAILED", "CANCELLED"].includes(snap.status)) {
          es.close();
          loadAll();
          api(`traffic/tests/${testId}/report`).then((r) => setReport(r.report)).catch(() => {});
        }
      } catch {}
    };
    es.onerror = () => {
      es.close();
    };
  }

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  async function generateToken() {
    setError("");
    setNotice("");
    setBusy("token");
    try {
      const res = await api("traffic/verify-target", {
        projectId: project.id,
        url: verifyUrl,
        method: verifyMethod,
        action: "generate",
      });
      setPublished(false);
      setVerifiedTargets(prev => prev.filter(t => t.origin !== res.target.origin));
      setPendingToken(res.target.token);
      setVerifyInstructions(res.instructions);
      setNotice("Publish the value shown below, then check ownership.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function verifyOwnership() {
    setError("");
    setNotice("");
    setBusy("verify");
    try {
      const res = await api("traffic/verify-target", {
        projectId: project.id,
        url: verifyUrl,
        method: verifyMethod,
        token: pendingToken || undefined,
        action: "verify",
      });
      resetProof();
      setNotice(`Verified origin ${res.target.origin} via ${res.target.method}.`);
      setTargetUrl(res.target.url);
      loadAll();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function createAndStart(e) {
    e.preventDefault();
    setError("");
    setNotice("");
    setReport(null);
    setLive(null);
    setBusy("start");
    try {
      const created = await api("traffic/tests", {
        projectId: project.id,
        name,
        targetUrl,
        mode,
        concurrency: Number(concurrency),
        plannedSessions: Number(plannedSessions),
        durationSec: Number(durationSec),
        rampUpSec: Number(rampUpSec),
        navigationTimeoutMs: Number(navTimeoutMs),
        deviceProfile,
        cacheEnabled,
        allowThirdParty,
        captureScreenshots,
        protocolVus: mode === "hybrid-k6" ? Number(protocolVus) : 0,
        journey: mode === "journey" ? journey : [],
        thresholds: { maxErrorRatePct: Number(maxErrorRatePct), maxAvgLoadMs: 8000, maxP95Ms: 12000 },
      });
      const test = created.test;
      setSelectedTest(test);
      await api(`traffic/tests/${test.id}/start`, {});
      setNotice(`Started real Playwright traffic test "${test.name}" (${test.id.slice(0, 8)}).`);
      openLiveStream(test.id);
      loadAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function emergencyStop(testId) {
    setBusy("stop");
    try {
      await api(`traffic/tests/${testId}/stop`, {});
      setNotice("Emergency stop sent — closing browser contexts.");
      loadAll();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function inspectTest(t) {
    setSelectedTest(t);
    setAiAnalysis(null);
    if (["QUEUED", "RUNNING"].includes(t.status)) {
      openLiveStream(t.id);
    }
    try {
      const r = await api(`traffic/tests/${t.id}/report`);
      setReport(r.report);
    } catch {
      setReport(null);
    }
  }

  async function runAiPlan() {
    setBusy("ai-plan");
    setError("");
    try {
      setAiPlan(await api("traffic/ai-plan", { projectId: project.id, targetUrl, objective: `${mode} test with ${plannedSessions} sessions` }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  async function runAiAnalyze() {
    if (!selectedTest?.id) return;
    setBusy("ai-analyze");
    setError("");
    try {
      setAiAnalysis(await api("traffic/ai-analyze", { testId: selectedTest.id }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }

  if (project?.localOnly) {
    return (
      <div className="surface pad">
        <h3>Traffic Testing Requires a Saved Project</h3>
        <p className="hint">Save this project first so target ownership verifications, audit logs, and test reports persist securely.</p>
      </div>
    );
  }

  let selectedOrigin;
  try { selectedOrigin = new URL(targetUrl).origin; } catch {}
  const canStart = verifiedTargets.some(v => v.verified && v.origin === selectedOrigin);
  const verifiedCount = verifiedTargets.filter((v) => v.verified).length;
  const maxConc = capacity?.limits?.maxConcurrency || 4;
  const maxSess = capacity?.limits?.maxPlannedSessions || 20;

  return (
    <div className="flow">
      <div className="row spread wrap gap">
        <div>
          <h1>Traffic testing</h1>
          <p className="hint" style={{ marginTop: 2 }}>
            Runs real isolated Playwright/Chromium browser contexts. Virtual sessions do <strong>not</strong> represent unique human visitors, unique IPs, or ad impressions.
          </p>
        </div>
        <button type="button" className="btn small secondary" onClick={runAiPlan} disabled={Boolean(busy)}>
          <Sparkles size={13} /> AI Test Planner
        </button>
      </div>

      {error && <div className="alert" role="alert">{error}</div>}
      {notice && !error && <div className="wingToast" role="status">{notice}</div>}

      {/* Worker Capacity Banner */}
      {capacity && (
        <details className="wingDetails">
          <summary>Test limits · {maxConc} browsers at once · {maxSess} visits · {capacity.limits.maxDurationSec}s maximum</summary>
          <p>Each visit opens a browser session. Simultaneous visits share server memory. Extra visits wait until a slot opens.</p>
          <p>{capacity.queueMode === "bullmq-redis" ? "A separate queue schedules tests." : "Tests share the app server. Start with one browser."}</p>
        </details>
      )}

      {aiPlan?.plan && (
        <div className="aiOutputBox">
          <span className="label">AI Planner Strategy ({aiPlan.model})</span>
          <p className="answer">{aiPlan.plan}</p>
        </div>
      )}

      {/* 1. Confirm you own the site */}
      <details className="wingDetails" open={!canStart}><summary>{canStart ? "Site verified · change site" : "Connect a site you own"}</summary>
        <div className="row spread wrap gap">
          <h3 className="row gap"><ShieldCheck size={16} className="orange" /> 1. Confirm you own the site ({verifiedCount} verified)</h3>
        </div>
        <p className="hint">Choose file or DNS and follow the one-time setup instructions. This prevents anyone else from sending test traffic to your site. For a local server, run WingOS locally.</p>
        <div className="row gap wrap requestBar">
          <select value={verifyMethod} disabled={!!busy} onChange={(e) => { resetProof(); setVerifyMethod(e.target.value); }} style={{ maxWidth: 180 }}>
            <option value="http">HTTP /.well-known</option>
            <option value="dns">DNS TXT Record</option>
            {localRunner && <option value="local">Localhost only</option>}
          </select>
          <input value={verifyUrl} disabled={!!busy} onChange={(e) => { resetProof(); setVerifyUrl(e.target.value); }} placeholder="https://your-site.com or http://localhost:5173" />
          <button type="button" className="btn small"
            disabled={!!busy || !verifyUrl || (!!pendingToken && !published)}
            onClick={verifyMethod === "local" || pendingToken ? verifyOwnership : generateToken}>
            {busy ? "Checking…" : verifyMethod === "local" || pendingToken ? "Check ownership" : "Set up this site"}
          </button>
        </div>
        {verifyInstructions && (
          <div className="aiOutputBox mono" style={{ fontSize: 11 }}>
            <button type="button" className="btn small secondary" onClick={() => navigator.clipboard.writeText(pendingToken).then(() => setNotice("Proof copied.")).catch(() => setError("Copy the value manually."))}>Copy value</button>
            <label className="miniCheck"><input type="checkbox" checked={published} onChange={e=>setPublished(e.target.checked)} /> I published this exact value. Check it now.</label>
            <div>{verifyInstructions[verifyMethod]}</div>
          </div>
        )}
        {verifiedTargets.filter((v) => v.verified).length > 0 && (
          <div className="row gap wrap">
            {verifiedTargets.filter((v) => v.verified).map((v) => (
              <button
                key={v.id}
                type="button"
                className={"pillBtn " + (selectedOrigin === v.origin ? "active" : "")}
                onClick={() => setTargetUrl(v.url)}
              >
                <CheckCircle2 size={11} className="green" /> {v.origin} ({v.method})
              </button>
            ))}
          </div>
        )}
      </details>

      {/* 2. Test Configuration */}
      <form onSubmit={createAndStart} className="surface pad flow">
        <h3>Simulate browser visits</h3>
        <div className="twoColForm">
          <label>Test Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
          <label>Verified Target URL<input value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="Verify above first…" required /></label>
          <label>
            Test Mode
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
          </label>
          <label>
            Device Profile (Emulated)
            <select value={deviceProfile} onChange={(e) => setDeviceProfile(e.target.value)}>
              <option value="desktop">Desktop (Emulated 1440×900)</option>
              <option value="tablet">Tablet (Emulated 768×1024)</option>
              <option value="mobile">Mobile (Emulated 390×844)</option>
            </select>
          </label>
        </div>

        <div className="kvGrid">
          <label>Concurrent Browsers (max {maxConc})<input type="number" min={1} max={maxConc} value={concurrency} onChange={(e) => setConcurrency(e.target.value)} /></label>
          <label>Planned Sessions (max {maxSess})<input type="number" min={1} max={maxSess} value={plannedSessions} onChange={(e) => setPlannedSessions(e.target.value)} /></label>
          <label>Duration Sec<input type="number" min={5} max={capacity?.limits?.maxDurationSec || 120} value={durationSec} onChange={(e) => setDurationSec(e.target.value)} /></label>
        </div>
        <details className="wingDetails"><summary>Advanced timing and browser settings</summary><div className="kvGrid">
          <label>Ramp-up Sec<input type="number" min={0} max={60} value={rampUpSec} onChange={(e) => setRampUpSec(e.target.value)} /></label>
          <label>Nav Timeout (ms)<input type="number" min={3000} max={30000} step={500} value={navTimeoutMs} onChange={(e) => setNavTimeoutMs(e.target.value)} /></label>
          <label>Auto-stop Error %<input type="number" min={5} max={100} value={maxErrorRatePct} onChange={(e) => setMaxErrorRatePct(e.target.value)} /></label>
        </div>

        {mode === "hybrid-k6" && (
          <div className="aiOutputBox flow">
            <p className="hint" style={{ margin: 0 }}>
              <strong>k6 Hybrid Status:</strong>{" "}
              {capacity?.k6?.available ? `${capacity.k6.version} ready — protocol VUs run separately from Playwright browser VUs.` : capacity?.k6?.reason || "k6 binary not installed; protocol load will report unavailable."}
            </p>
            <label style={{ maxWidth: 220 }}>
              Protocol VUs (separate from browsers)
              <input type="number" min={0} max={10} value={protocolVus} onChange={(e) => setProtocolVus(e.target.value)} />
            </label>
          </div>
        )}

        {mode === "journey" && (
          <div className="aiOutputBox flow">
            <strong>Approved User Journey Steps (destructive/checkout actions blocked)</strong>
            {journey.map((st, idx) => (
              <div key={idx} className="row gap wrap">
                <select value={st.type} style={{ maxWidth: 140 }} onChange={(e) => setJourney(journey.map((x, i) => (i === idx ? { ...x, type: e.target.value } : x)))}>
                  {["navigate", "wait", "scroll", "click", "search", "assertText"].map((t) => <option key={t}>{t}</option>)}
                </select>
                <input placeholder="Selector / path" value={st.target} onChange={(e) => setJourney(journey.map((x, i) => (i === idx ? { ...x, target: e.target.value } : x)))} />
                <input placeholder="Value / expected text" value={st.value} onChange={(e) => setJourney(journey.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))} />
                <button type="button" className="icon" onClick={() => setJourney(journey.filter((_, i) => i !== idx))}><Trash2 size={13} /></button>
              </div>
            ))}
            <button
              type="button"
              className="btn small secondary"
              style={{ width: "fit-content" }}
              onClick={() => setJourney([...journey, { type: "scroll", target: "", value: "600" }])}
            >
              <Plus size={12} /> Add Step
            </button>
          </div>
        )}

        <div className="row gap wrap">
          <label className="miniCheck"><input type="checkbox" checked={cacheEnabled} onChange={(e) => setCacheEnabled(e.target.checked)} /> Enable browser cache</label>
          <label className="miniCheck"><input type="checkbox" checked={allowThirdParty} onChange={(e) => setAllowThirdParty(e.target.checked)} /> Allow 3rd-party requests</label>
          <label className="miniCheck"><input type="checkbox" checked={captureScreenshots} onChange={(e) => setCaptureScreenshots(e.target.checked)} /> Capture sample screenshot</label>
        </div>

        </details>
        <div className="row gap">
          {!canStart && <span className="hint">Select a verified address above to start.</span>}
          <button type="submit" className="btn small" disabled={Boolean(busy) || !canStart}>
            {busy === "start" ? <Loader2 size={13} className="spin" /> : <Play size={13} />} Start Browser Test
          </button>
          {selectedTest && ["QUEUED", "RUNNING"].includes(live?.status || selectedTest.status) && (
            <button type="button" className="btn small secondary" onClick={() => emergencyStop(selectedTest.id)}>
              <Square size={13} /> Emergency Stop
            </button>
          )}
        </div>
      </form>

      {/* 3. Live Monitoring Dashboard */}
      {live && (
        <section className="surface pad flow">
          <div className="row spread wrap gap">
            <h3>Live Monitoring — <span className="orange">{live.status}</span></h3>
            <span className="mono dim" style={{ fontSize: 11 }}>{live.engine} ({live.engineVersion}) · {live.elapsedSec}s elapsed</span>
          </div>
          <div className="wingMeters">
            <label>Visits completed · {live.completedSessions}/{live.plannedSessions}<progress value={live.completedSessions} max={live.plannedSessions || 1} /></label>
            <label>HTTP errors · {live.httpErrorRatePct}%<progress value={live.httpErrorRatePct} max={100} /></label>
          </div>
          <div className="kvGrid mono">
            <div><span>Active Browser Sessions</span><strong>{live.activeSessions}</strong></div>
            <div><span>Completed / Planned</span><strong>{live.completedSessions} / {live.plannedSessions}</strong></div>
            <div><span>Failed Sessions</span><strong>{live.failedSessions}</strong></div>
            <div><span>Successful Navigations</span><strong>{live.successfulNavigations}</strong></div>
            <div><span>Observed HTTP Requests</span><strong>{live.totalNetworkRequests}</strong></div>
            <div><span>RPS (Observed)</span><strong>{live.requestsPerSecond}</strong></div>
            <div><span>Avg / Median Load</span><strong>{live.avgLoadMs ?? "—"} / {live.medianLoadMs ?? "—"} ms</strong></div>
            <div><span>P95 / P99 Load</span><strong>{live.p95LoadMs ?? "—"} / {live.p99LoadMs ?? "—"} ms</strong></div>
            <div><span>HTTP Error Rate</span><strong>{live.httpErrorRatePct}%</strong></div>
            <div><span>Nav Failure Rate</span><strong>{live.navFailureRatePct}%</strong></div>
            <div><span>Transferred</span><strong>{(live.transferredBytes / 1024).toFixed(1)} KB</strong></div>
            <div><span>Worker CPU / RAM</span><strong>{live.workerCpuPct ?? "—"}% / {live.workerRamMb} MB</strong></div>
          </div>
          {liveHistory.length > 1 && (
            <div style={{ width: "100%", height: 220 }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={liveHistory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                  <XAxis dataKey="t" tick={{ fill: "var(--dim)", fontSize: 10 }} />
                  <YAxis tick={{ fill: "var(--dim)", fontSize: 10 }} />
                  <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", color: "var(--ink)" }} />
                  <Legend />
                  <Line type="monotone" dataKey="active" name="Active Sessions" stroke="#f08c5e" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="avgMs" name="Avg Load (ms)" stroke="#60a5fa" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="errPct" name="HTTP Err %" stroke="#ef4444" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}

      {/* 4. Completed Report */}
      {report && (
        <section className="surface pad flow printableReport">
          <div className="row spread wrap gap">
            <div>
              <h3>Performance Report: {report.name}</h3>
              <p className="mono dim" style={{ fontSize: 11 }}>
                {report.targetUrl} · {report.status} · {report.engine} · Emulated: {report.deviceProfile?.id}
              </p>
            </div>
            <div className="row gap wrap no-print">
              <button type="button" className="btn small secondary" onClick={runAiAnalyze} disabled={Boolean(busy)}>
                <Sparkles size={13} /> AI Analyze
              </button>
              <a className="btn small secondary" href={`/api/traffic/tests/${report.testId}/export?format=json`}>
                <Download size={13} /> JSON
              </a>
              <a className="btn small secondary" href={`/api/traffic/tests/${report.testId}/export?format=csv`}>
                <Download size={13} /> CSV
              </a>
              <button type="button" className="btn small secondary" onClick={() => window.print()}>
                <Printer size={13} /> Print / PDF
              </button>
            </div>
          </div>

          <div className="kvGrid mono">
            <div><span>Sessions (OK / Fail)</span><strong>{report.summary.completedSessions - report.summary.failedSessions} / {report.summary.failedSessions}</strong></div>
            <div><span>Isolated Contexts Verified</span><strong>{report.summary.isolatedContextsVerified} / {report.summary.completedSessions}</strong></div>
            <div><span>Navigations</span><strong>{report.summary.successfulNavigations}</strong></div>
            <div><span>HTTP Requests</span><strong>{report.summary.observedNetworkRequests}</strong></div>
            <div><span>Protocol VUs (k6)</span><strong>{report.summary.protocolVusExecuted || "Not run"}</strong></div>
            <div><span>Avg / P95 / P99</span><strong>{report.summary.avgLoadMs ?? "—"} / {report.summary.p95LoadMs ?? "—"} / {report.summary.p99LoadMs ?? "—"} ms</strong></div>
            <div><span>Lab TTFB / FCP / LCP</span><strong>{report.frontendPerformance.ttfbMs ?? "—"} / {report.frontendPerformance.fcpMs ?? "—"} / {report.frontendPerformance.lcpMs ?? "—"} ms</strong></div>
            <div><span>CLS / INP</span><strong>{report.frontendPerformance.cls ?? "—"} / Not measured</strong></div>
          </div>

          {report.thresholdViolations?.length > 0 && (
            <div className="alert">
              <strong>Threshold Violations:</strong> {report.thresholdViolations.join(" · ")}
            </div>
          )}

          {aiAnalysis?.answer && (
            <div className="aiOutputBox">
              <span className="label">AI Report Analysis ({aiAnalysis.model}) — hypotheses separated from measurements</span>
              <p className="answer">{aiAnalysis.answer}</p>
            </div>
          )}

          <div className="twoColCharts">
            {report.resourceBreakdown?.length > 0 && (
              <div style={{ width: "100%", height: 220 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report.resourceBreakdown.map((r) => ({ name: r.type, kb: Math.round((r.bytes / 1024) * 10) / 10 }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                    <XAxis dataKey="name" tick={{ fill: "var(--dim)", fontSize: 10 }} />
                    <YAxis unit=" KB" tick={{ fill: "var(--dim)", fontSize: 10 }} />
                    <Tooltip contentStyle={{ background: "var(--tile)", border: "1px solid var(--line)", color: "var(--ink)" }} />
                    <Bar dataKey="kb" fill="#f08c5e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            {report.sampleScreenshot && (
              <div className="flow">
                <span className="label">Sample Emulated Viewport Screenshot</span>
                <img src={report.sampleScreenshot} alt="Captured virtual browser viewport" style={{ width: "100%", borderRadius: 8, border: "1px solid var(--line)" }} />
              </div>
            )}
          </div>

          {report.failedEndpoints?.length > 0 && (
            <div>
              <span className="label">Failed Endpoints</span>
              {report.failedEndpoints.map((fe) => (
                <div key={fe.key} className="checkRow mono" style={{ fontSize: 11 }}>
                  <AlertCircle size={13} className="orange" /> {fe.key} — HTTP {fe.status} ({fe.count}x) {fe.reason}
                </div>
              ))}
            </div>
          )}

          <div>
            <span className="label">Limitations</span>
            <ul className="hint" style={{ margin: "6px 0 0 18px", fontSize: 12 }}>
              {report.limitations.map((l, i) => <li key={i}>{l}</li>)}
            </ul>
          </div>
        </section>
      )}

      {/* 5. Test History */}
      <section className="surface pad flow">
        <h3>Traffic Test History ({tests.length})</h3>
        {tests.length === 0 ? (
          <p className="hint">No traffic tests recorded yet for this project.</p>
        ) : (
          <div className="netTableWrap">
            <table className="netTable mono">
              <thead>
                <tr><th>Name</th><th>Mode</th><th>Status</th><th>Sessions</th><th>Avg Load</th><th>Target</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {tests.map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.name}</strong></td>
                    <td className="dim">{t.mode}</td>
                    <td><span className={"statusPill " + (t.status === "COMPLETED" ? "ok" : t.status === "FAILED" ? "bad" : "warn")}>{t.status}</span></td>
                    <td>{t.summary ? `${t.summary.completedSessions} (${t.summary.failedSessions} fail)` : "—"}</td>
                    <td>{t.summary?.avgLoadMs != null ? `${t.summary.avgLoadMs} ms` : "—"}</td>
                    <td className="dim">{t.targetUrl}</td>
                    <td className="row gap">
                      <button type="button" className="btn small secondary" onClick={() => inspectTest(t)}>View</button>
                      <button
                        type="button"
                        className="icon"
                        onClick={async () => {
                          await api(`traffic/tests/${t.id}`, null, "DELETE").catch(() => {});
                          loadAll();
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
