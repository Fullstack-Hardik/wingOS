"use client";
import { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Plus,
  LogOut,
  Box,
  Trash2,
  X,
  Globe,
} from "lucide-react";
import { Brand, Backdrop } from "../../client/Brand";
import { api } from "../../client/api.mjs";
import { target } from "../../client/inspect.mjs";
import { Spotlight } from "../../client/Spotlight";
import Workspace from "../../client/Workspace";
export default function Projects() {
  const [data, setData] = useState(),
    [project, open] = useState(),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  const modal = useRef(null);
  useEffect(() => {
    api("projects")
      .then(setData)
      .catch((e) => {
        if (e.message.startsWith("Sign in")) location.replace("/login");
        else setMsg(e.message);
      });
  }, []);
  async function create(e) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setMsg("");
    try {
      const fields = new FormData(form),
        url = target(fields.get("url"));
      if (new URL(url).origin === location.origin)
        throw Error("Use a separate app or port for your project.");
      const p = await api("projects", {
        name: fields.get("name"),
        url,
        authorized: fields.has("allowed"),
      });
      setData({ ...data, projects: [p, ...data.projects] });
      form.reset();
      modal.current.close();
      open(p);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(p) {
    if (!confirm("Delete project “" + p.name + "” from WingOS?")) return;
    try {
      await api("projects/" + p.id, null, "DELETE");
      setData({
        ...data,
        projects: data.projects.filter((x) => x.id !== p.id),
      });
    } catch (e) {
      setMsg(e.message);
    }
  }
  async function logout() {
    try {
      await api("auth/sign-out", {});
      location.replace("/");
    } catch (e) {
      setMsg(e.message);
    }
  }
  if (project)
    return (
      <Workspace project={project} onExit={() => open(null)} ai={data.ai} />
    );
  return (
    <main className="projectList">
      <Backdrop />
      <div className="loginBar row spread">
        <Brand />
        {data && (
          <div className="row gap">
            <span className="dim account">{data.user.email}</span>
            <button className="icon" aria-label="Log out" onClick={logout}>
              <LogOut />
            </button>
          </div>
        )}
      </div>
      <section className="projectPanel">
        {msg && !modal.current?.open && (
          <div className="alert" role="alert">
            {msg} <a href="/demo">Try demo</a>
          </div>
        )}
        {!data ? (
          <p>{msg ? "" : "Opening your projects…"}</p>
        ) : (
          <>
            <div className="row spread gap">
              <div>
                <div className="label">
                  <Box size={15} /> Personal workspace
                </div>
                <h1>Projects</h1>
              </div>
              <button
                className="btn"
                onClick={() => {
                  setMsg("");
                  modal.current.showModal();
                }}
              >
                <Plus size={17} /> New project
              </button>
            </div>
            {!data.projects.length ? (
              <div className="empty">
                <Globe size={38} className="orange" />
                <h2>Start with your app’s URL.</h2>
                <p>
                  Use a local server or a site you manage.
                  <br />
                  Add a network capture or a code folder when you’re ready.
                </p>
                <a className="textLink" href="/demo">
                  Explore a sample project <ArrowUpRight size={15} />
                </a>
              </div>
            ) : (
              <div className="libraryGrid">
                {data.projects.map((p) => (
                  <article key={p.id}>
                    <Spotlight size={320} />
                    <button className="openProject" onClick={() => open(p)}>
                      <Box className="orange" size={23} />
                      <h3>{p.name}</h3>
                      <p>{p.url}</p>
                      <span className="textLink">
                        Open project <ArrowRight size={15} />
                      </span>
                    </button>
                    <button
                      className="icon discard"
                      aria-label={"Delete " + p.name}
                      onClick={() => remove(p)}
                    >
                      <Trash2 />
                    </button>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </section>
      <dialog
        className="newProject"
        ref={modal}
        onClose={() => setMsg("")}
        aria-label="New project"
      >
        <div className="row spread">
          <h2>New project</h2>
          <button
            className="icon"
            aria-label="Close"
            onClick={() => modal.current.close()}
          >
            <X />
          </button>
        </div>
        <p>
          WingOS saves the name and URL. Keep private tokens out of the address.
        </p>
        <form onSubmit={create}>
          <label>
            Project name
            <input
              autoFocus
              name="name"
              required
              maxLength={64}
              placeholder="Storefront"
            />
          </label>
          <label>
            Website or API URL
            <input
              name="url"
              required
              maxLength={1800}
              placeholder="http://localhost:5173"
            />
          </label>
          <label className="check">
            <input name="allowed" type="checkbox" required /> I own this app or
            have permission to inspect it.
          </label>
          {msg && (
            <div className="alert" role="alert">
              {msg}
            </div>
          )}
          <button className="btn full" disabled={busy}>
            Create project <ArrowRight size={16} />
          </button>
        </form>
      </dialog>
    </main>
  );
}
