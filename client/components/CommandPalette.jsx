"use client";
import { useEffect } from "react";
import { Command } from "cmdk";
import { Search } from "lucide-react";

export default function CommandPalette({
  open,
  onOpenChange,
  modules = [],
  actions = [],
  onSelectModule,
  onRunAction,
}) {
  useEffect(() => {
    const down = (e) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === "Escape" && open) {
        onOpenChange(false);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, [open, onOpenChange]);

  if (!open) return null;

  return (
    <div
      className="cmdOverlay"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace Command Palette"
      onClick={() => onOpenChange(false)}
    >
      <div className="cmdModal" onClick={(e) => e.stopPropagation()}>
        <Command label="Command Menu">
          <div className="cmdInputRow">
            <Search size={15} className="dim" />
            <Command.Input autoFocus placeholder="Jump to module or run action…" />
          </div>
          <Command.List className="cmdList">
            <Command.Empty className="cmdEmpty">No matching modules or actions.</Command.Empty>

            <Command.Group heading="Workspace Modules" className="cmdGroup">
              {modules.map((m) => (
                <Command.Item
                  key={m.id}
                  value={m.title}
                  onSelect={() => {
                    onSelectModule(m.id);
                    onOpenChange(false);
                  }}
                  className="cmdItem"
                >
                  <m.icon size={15} className="orange" />
                  <span>{m.title}</span>
                </Command.Item>
              ))}
            </Command.Group>

            {actions.length > 0 && (
              <Command.Group heading="Actions" className="cmdGroup">
                {actions.map((a) => (
                  <Command.Item
                    key={a.id}
                    value={a.label}
                    onSelect={() => {
                      a.run();
                      onOpenChange(false);
                    }}
                    className="cmdItem"
                  >
                    <a.icon size={15} className="dim" />
                    <span>{a.label}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
