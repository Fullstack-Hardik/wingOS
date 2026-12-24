"use client";
import { useState, useEffect } from "react";
import { Compass, MonitorPlay } from "lucide-react";
import { TopNav } from "../../components/TopNav";
import { api } from "../../lib/api.mjs";

export default function Tools() {
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api("session").then(({ user }) => {
      if (user) setUser(user);
      else location.replace("/login?next=/tools");
    }).catch(e => setError(e.message));
  }, []);
  if (!user) return <main className="projectPanel">{error || "Checking session…"}</main>;
  return <main className="projectList">
    <TopNav active="tools" user={user} />
    <section className="projectPanel">
      <h1>Tools</h1>
      <p className="dim">These tools open separately. Their activity is not added to your project reports.</p>
      <div className="libraryGrid">
        <article className="flow pad"><h2>Search the web</h2><p>Look up a status code or find framework documentation. Remote browsing requires an available browser engine.</p>
        <a className="btn secondary" href="/browser"><Compass size={16} /> Browser</a>
        </article>
        <article className="flow pad"><h2>Watch a tutorial</h2><p>Paste a YouTube link or search by topic. Queue videos to watch while you work through a fix.</p>
        <a className="btn secondary" href="/youtube"><MonitorPlay size={16} /> YouTube</a></article>
      </div>
    </section>
  </main>;
}
