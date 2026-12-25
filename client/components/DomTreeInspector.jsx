"use client";
import { useState } from "react";
import { ChevronRight, ChevronDown, AlertCircle, CheckCircle2, Smartphone, Monitor, Database } from "lucide-react";

function DomNodeRow({ node, depth = 0, selectedId, onSelect }) {
  const [open, setOpen] = useState(depth < 2);
  const hasKids = node.children?.length > 0;
  const isSelected = selectedId === node.id;

  return (
    <div>
      <button
        type="button"
        className={"domRow mono " + (isSelected ? "selected" : "")}
        style={{ paddingLeft: 8 + depth * 14 }}
        onClick={() => {
          onSelect(node);
          if (hasKids) setOpen((o) => !o);
        }}
      >
        {hasKids ? (open ? <ChevronDown size={12} /> : <ChevronRight size={12} />) : <span style={{ width: 12 }} />}
        <span className="orange">&lt;{node.tag}</span>
        {node.elId && <span className="green">#{node.elId}</span>}
        {node.classes?.length > 0 && <span className="dim">.{node.classes.slice(0, 2).join(".")}</span>}
        <span className="orange">&gt;</span>
        {node.textPreview && <span className="dim domText">{node.textPreview.slice(0, 32)}</span>}
      </button>
      {open &&
        hasKids &&
        node.children.map((ch) => (
          <DomNodeRow
            key={ch.id}
            node={ch}
            depth={depth + 1}
            selectedId={selectedId}
            onSelect={onSelect}
          />
        ))}
    </div>
  );
}

export default function DomTreeInspector({ deep }) {
  const [selected, setSelected] = useState(deep?.dom?.tree || null);
  const [subTab, setSubTab] = useState("elements"); // elements | styles | a11y | media | storage

  if (!deep) {
    return (
      <div className="chartEmpty">
        Run <strong>Inspect Website (Playwright + CDP)</strong> to capture the live DOM tree, computed CSS, responsive layout checks, axe-core accessibility audit, broken media, and application storage keys.
      </div>
    );
  }

  return (
    <div className="flow">
      <div className="row spread wrap gap">
        <div className="row gap wrap">
          {[
            ["elements", `Elements (${deep.dom?.totalNodes || 0})`],
            ["styles", `Stylesheets (${deep.styles?.stylesheets?.length || 0})`],
            ["a11y", `Accessibility (${deep.accessibility?.violations?.length || 0})`],
            ["media", `Images & Links (${deep.images?.broken?.length || 0} broken)`],
            ["storage", "Application Storage"],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={"pillBtn " + (subTab === id ? "active" : "")}
              onClick={() => setSubTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="row gap wrap mono" style={{ fontSize: 11 }}>
          <span className="row gap">
            <Monitor size={13} />
            Desktop: {deep.responsive?.desktop?.horizontalOverflow ? <span className="orange">Overflow</span> : <span className="green">OK</span>}
          </span>
          <span className="row gap">
            <Smartphone size={13} />
            Mobile 390px: {deep.responsive?.mobile?.horizontalOverflow ? <span className="orange">Overflow</span> : <span className="green">OK</span>}
          </span>
        </div>
      </div>

      {subTab === "elements" && (
        <div className="domSplit">
          <div className="surface domTreePane">
            {deep.dom?.tree ? (
              <DomNodeRow
                node={deep.dom.tree}
                selectedId={selected?.id}
                onSelect={setSelected}
              />
            ) : (
              <p className="hint" style={{ padding: 14 }}>DOM tree unavailable.</p>
            )}
            {deep.dom?.truncated && (
              <p className="hint" style={{ padding: "8px 12px", margin: 0 }}>
                Showing first 200 DOM nodes of {deep.dom.totalNodes}.
              </p>
            )}
          </div>

          <div className="surface pad flow">
            {selected ? (
              <>
                <h4 className="mono orange">&lt;{selected.tag}&gt;</h4>
                <div className="kvGrid mono">
                  <div><span>Dimensions</span><strong>{selected.rect.width} × {selected.rect.height}px</strong></div>
                  <div><span>Position</span><strong>top {selected.rect.top}, left {selected.rect.left}</strong></div>
                  <div><span>Display</span><strong>{selected.computed.display}</strong></div>
                  <div><span>Color</span><strong>{selected.computed.color}</strong></div>
                  <div><span>Background</span><strong>{selected.computed.backgroundColor}</strong></div>
                  <div><span>Font</span><strong>{selected.computed.fontSize} · {selected.computed.fontFamily}</strong></div>
                </div>
                {Object.keys(selected.attrs || {}).length > 0 && (
                  <div>
                    <span className="label">Attributes</span>
                    <div className="mono" style={{ fontSize: 11, marginTop: 6 }}>
                      {Object.entries(selected.attrs).map(([k, v]) => (
                        <div key={k} style={{ overflowWrap: "anywhere" }}>
                          <span className="orange">{k}</span>=&quot;{v}&quot;
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {selected.inlineStyle && (
                  <div>
                    <span className="label">Inline Style</span>
                    <pre className="response" style={{ marginTop: 6 }}>{selected.inlineStyle}</pre>
                  </div>
                )}
              </>
            ) : (
              <p className="hint">Click any element in the DOM tree to inspect its box dimensions, attributes, and computed styles.</p>
            )}
          </div>
        </div>
      )}

      {subTab === "styles" && (
        <div className="surface pad flow">
          {(deep.styles?.stylesheets || []).map((s, idx) => (
            <div key={idx} className="checkRow" style={{ flexDirection: "column" }}>
              <div className="row spread wrap gap" style={{ width: "100%" }}>
                <strong className="mono" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{s.href}</strong>
                <span className="pillBadge">{s.crossOriginRestricted ? "Cross-origin restricted" : `${s.ruleCount} rules`}</span>
              </div>
              {s.sampleSelectors?.length > 0 && (
                <div className="mono dim" style={{ fontSize: 11 }}>
                  Selectors: {s.sampleSelectors.join(" , ")}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {subTab === "a11y" && (
        <div className="surface pad flow">
          <div className="row spread">
            <h4>axe-core Accessibility Audit</h4>
            <span className="pillBadge">{deep.accessibility?.passesCount || 0} rules passed</span>
          </div>
          {deep.accessibility?.violations?.length ? (
            deep.accessibility.violations.map((v) => (
              <div key={v.id} className="checkRow">
                <AlertCircle size={15} className="orange" />
                <div>
                  <strong>{v.help} <span className="sevTag medium">{v.impact}</span></strong>
                  <p style={{ fontSize: 12 }}>{v.description}</p>
                  <p className="mono dim" style={{ fontSize: 11 }}>
                    {v.nodesCount} node(s) · e.g. {v.samples?.[0]?.target || ""}
                  </p>
                </div>
              </div>
            ))
          ) : (
            <div className="row gap green">
              <CheckCircle2 size={16} /> No accessibility violations detected by axe-core.
            </div>
          )}
        </div>
      )}

      {subTab === "media" && (
        <div className="twoColCharts">
          <div className="surface pad flow">
            <h4>Images ({deep.images?.total || 0} total · {deep.images?.broken?.length || 0} broken · {deep.images?.oversized?.length || 0} oversized)</h4>
            {(deep.images?.list || []).slice(0, 20).map((img, i) => (
              <div key={i} className="checkRow mono" style={{ fontSize: 11 }}>
                {img.broken ? <AlertCircle size={13} className="orange" /> : <CheckCircle2 size={13} className="green" />}
                <div style={{ overflowWrap: "anywhere" }}>
                  <div>{img.src || "(no src)"}</div>
                  <div className="dim">
                    {img.naturalWidth}×{img.naturalHeight}px · alt: {img.hasAlt ? `"${img.alt || ""}"` : "MISSING"}
                    {img.oversized ? " · oversized" : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="surface pad flow">
            <h4>Links ({deep.links?.total || 0} total · {deep.links?.internal || 0} internal · {deep.links?.external || 0} external)</h4>
            {(deep.links?.list || []).slice(0, 25).map((l, i) => (
              <div key={i} className="checkRow mono" style={{ fontSize: 11, justifyContent: "space-between" }}>
                <span style={{ overflowWrap: "anywhere" }}>{l.text || l.href}</span>
                <span className="pillBadge">{l.internal ? "internal" : "external"}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "storage" && (
        <div className="twoColCharts">
          <div className="surface pad flow">
            <h4 className="row gap"><Database size={14} className="orange" /> Cookies Metadata ({deep.resources?.cookies?.length || 0})</h4>
            <p className="hint" style={{ margin: 0 }}>Cookie values are never displayed or stored.</p>
            {(deep.resources?.cookies || []).map((c, i) => (
              <div key={i} className="checkRow mono" style={{ fontSize: 11 }}>
                <div>
                  <strong>{c.name}</strong> ({c.domain})
                  <div className="dim">HttpOnly: {String(c.httpOnly)} · Secure: {String(c.secure)} · SameSite: {c.sameSite} · len: {c.valueLength}</div>
                </div>
              </div>
            ))}
            {!deep.resources?.cookies?.length && <p className="hint">No cookies observed.</p>}
          </div>
          <div className="surface pad flow">
            <h4>Storage Keys, Service Workers &amp; Manifest</h4>
            <div className="mono dim" style={{ fontSize: 11 }}>
              localStorage keys: {(deep.resources?.localStorage || []).map((k) => `${k.key} (${k.sizeBytes}B)`).join(", ") || "None"}
            </div>
            <div className="mono dim" style={{ fontSize: 11 }}>
              sessionStorage keys: {(deep.resources?.sessionStorage || []).map((k) => `${k.key} (${k.sizeBytes}B)`).join(", ") || "None"}
            </div>
            <div className="mono dim" style={{ fontSize: 11 }}>
              Service Workers: {deep.resources?.serviceWorkers?.length || 0} · Caches: {(deep.resources?.caches || []).join(", ") || "None"}
            </div>
            <div className="mono dim" style={{ fontSize: 11 }}>
              Web Manifest: {deep.resources?.manifestHref || "None detected"}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
