"use client";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Globe } from "lucide-react";
import { Brand, Backdrop } from "../../client/Brand";
import { target } from "../../client/inspect.mjs";
import Workspace from "../../client/Workspace";

// One browser-only inspection. No account, saved project or server-side fetch.
export default function Inspect() {
  const [current, open] = useState(null);
  const [message, notify] = useState("");
  function begin(event) {
    event.preventDefault();
    try {
      const fields = new FormData(event.currentTarget);
      if (!fields.has("permission"))
        throw Error("Confirm your permission to inspect this app.");
      const url = target(fields.get("url"));
      if (new URL(url).origin === location.origin)
        throw Error("Choose a different origin from WingOS.");
      notify("");
      open({ url, name: new URL(url).host });
    } catch (err) {
      notify(err.message);
    }
  }
  if (current)
    return <Workspace project={current} temporary onExit={() => open(null)} />;
  return (
    <main className="loginScreen">
      <Backdrop />
      <div className="loginBar row spread">
        <Brand />
        <a className="textLink" href="/">
          <ArrowLeft size={15} /> Home
        </a>
      </div>
      <section className="loginCard">
        <div className="label" style={{ marginBottom: 18 }}>
          <Globe size={16} /> Temporary workspace
        </div>
        <h1>Inspect a URL</h1>
        <p>
          Try your own site or local server. This session stays in this tab.
          Export the report before leaving.
        </p>
        <form onSubmit={begin}>
          <label>
            Website or API URL
            <input
              name="url"
              type="text"
              inputMode="url"
              autoComplete="off"
              placeholder="http://localhost:5173"
              maxLength={1800}
              required
            />
          </label>
          <label className="check">
            <input required name="permission" type="checkbox" />I own this app
            or have permission to inspect it.
          </label>
          {message && (
            <div className="alert" role="alert">
              {message}
            </div>
          )}
          <button className="btn full">
            Open workspace <ArrowRight size={16} />
          </button>
        </form>
        <p className="hint">
          Requests run in your browser. If the site blocks access, import a HAR
          file from DevTools.
        </p>
        <a className="textLink" href="/demo">
          Try a sample project <ArrowRight size={14} />
        </a>
      </section>
    </main>
  );
}
