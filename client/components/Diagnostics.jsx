"use client";
import { useState, useEffect } from "react";
import { api } from "../lib/api.mjs";

export function Agents() {
  const [state, set] = useState({});
  useEffect(() => {
    let live = true;
    const refresh = () =>
      api("agents")
        .then((x) => {
          if (live) set(x);
        })
        .catch(() => {
          if (live) set({ planner: "Unknown", manager: "Unknown" });
        });
    refresh();
    const id = setInterval(() => {
      if (!document.hidden) refresh();
    }, 90000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);
  return (
    <div
      className="agentLine"
      title={
        state.checked
          ? "Model API checked " + new Date(state.checked).toLocaleTimeString()
          : "Model availability"
      }
    >
      {["planner", "manager"].map((k) => (
        <span key={k}>
          <i data-state={state[k]} />
          {k} <small>{state[k] || "Checking"}</small>
        </span>
      ))}
    </div>
  );
}

export function Plot({ rows, title, unit, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="plot">
      <div className="row spread">
        <h3>{title}</h3>
        <small>{unit}</small>
      </div>
      <div className="plotArea">
        {[1, 0.5, 0].map((n) => (
          <div className="rule" key={n} style={{ bottom: n * 100 + "%" }}>
            <span>{Math.round(n * max * 10) / 10}</span>
          </div>
        ))}
        {rows.map((r, i) => (
          <div className="column" key={i} title={r.detail || r.label}>
            <div
              style={{
                height: (r.value / max) * 100 + "%",
                background: r.bad ? "#ed795e" : undefined,
              }}
            >
              <b>{r.value || ""}</b>
            </div>
            <small>{r.label}</small>
          </div>
        ))}
        {empty && <p>{empty}</p>}
      </div>
    </section>
  );
}

export function checksFor(page, summary, findings) {
  const html = page?.html;
  return [
    ...(html
      ? [
          ["missing_title", !html.title],
          ["missing_description", !html.description],
          ["missing_viewport", !html.viewport],
          ["missing_alt", html.missingAlt > 0],
          ["missing_h1", !html.h1],
        ]
      : []),
    ...(page?.security
      ? [
          ["missing_csp", !page.security.contentSecurityPolicy],
          ["missing_hsts", !page.security.strictTransportSecurity],
        ]
      : []),
    ["console_errors", summary.errors > 0],
    ["slow_requests", summary.slow > 0],
    [
      "route_match",
      findings.some((f) => f.detail?.includes("Possible handler")),
    ],
  ]
    .filter(([, flag]) => flag)
    .map(([key]) => key);
}
export function Evidence({ network, page, code, events }) {
  const rows = network.slice(-12);
  const steps = [
    ["Source", code.files ? code.files + " files" : "Not imported"],
    ["HTTP", page ? "HTTP " + page.status : network.length + " requests"],
    ["SEO", page?.html ? "HTML parsed" : "No HTML"],
    ["Runtime", events.length + " events"],
  ];
  return (
    <>
      <div className="steps">
        {steps.map(([key, value], i) => (
          <div key={key}>
            <small>
              0{i + 1} / {key}
            </small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <div className="plotPair">
        <Plot
          title="Response time"
          unit="ms · last 12"
          rows={rows.map((r, i) => ({
            value: r.ms ?? 0,
            label: i + 1,
            detail: r.method + " " + r.path,
            bad: !r.status || r.status >= 400,
          }))}
          empty={!rows.length ? "Send a request to measure latency." : ""}
        />
        <Plot
          title="HTTP responses"
          unit="requests"
          rows={["2xx", "3xx", "4xx", "5xx", "Other"].map((label, i) => ({
            label,
            bad: i >= 2,
            value: network.filter((r) =>
              i === 4 ? r.status < 200 : Math.floor(r.status / 100) === i + 2,
            ).length,
          }))}
        />
      </div>
    </>
  );
}
