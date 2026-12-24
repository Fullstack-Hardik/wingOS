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
      <div className="row gap wrap">
        <a className="btn secondary" href="/browser"><Compass size={16} /> Browser</a>
        <a className="btn secondary" href="/youtube"><MonitorPlay size={16} /> YouTube</a>
      </div>
    </section>
  </main>;
}
