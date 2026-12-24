import { Compass, MonitorPlay, Sparkles } from "lucide-react";
export default function Assistant() {
  return (
    <nav aria-label="Wing assistant" className="wingDock">
      <Sparkles size={16} />
      <a
        href="/browser"
        target="_blank"
        rel="noopener"
        title="Browser"
        aria-label="Browser"
      >
        <Compass size={19} />
      </a>
      <a
        href="/youtube"
        target="_blank"
        rel="noopener"
        title="YouTube"
        aria-label="YouTube"
      >
        <MonitorPlay size={20} />
      </a>
    </nav>
  );
}
