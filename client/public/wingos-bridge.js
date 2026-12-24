// Optional tool for development builds of your app only.
// No history, cookies, form fields, headers, queries or response bodies.
(() => {
  if (window.parent === window || window.__wingOSBridge) return;
  const destination = new URL(document.currentScript.src).origin;
  if (destination === "null") return;
  window.__wingOSBridge = true;
  let remaining = 350;
  const send = (kind, data) => {
    if (remaining-- <= 0) return;
    parent.postMessage({ wing: "wingos-v1", kind, ...data }, destination);
  };
  const clean = (value) =>
    String(value)
      .slice(0, 400)
      .replace(
        /(authorization|cookie|password|secret|token|api[-_]?key|bearer)\b.*/gi,
        "[redacted]",
      )
      .replace(/[\w.+-]+@[\w.-]+\.\w+/g, "[email]")
      .replace(/[?#][^\s]*/g, "")
      .replace(/[\w-]{32,}/g, "[redacted]");
  for (const level of ["error", "warn"]) {
    const original = console[level];
    console[level] = function (...args) {
      original.apply(this, args);
      send(level, {
        message: clean(args.filter((v) => typeof v === "string").join(" ")),
      });
    };
  }
  window.addEventListener("error", (e) =>
    send("error", { message: clean(e.message || "Resource failed") }),
  );
  window.addEventListener("unhandledrejection", (e) =>
    send("rejection", {
      message: clean(e.reason?.message || "Uncaught promise rejection"),
    }),
  );
  const original = window.fetch;
  window.fetch = async function (input, options) {
    const start = performance.now();
    let response;
    try {
      return (response = await original.apply(this, arguments));
    } finally {
      try {
        const u = new URL(
          input instanceof Request ? input.url : input,
          location.href,
        );
        if (u.origin === location.origin)
          send("request", {
            url: u.origin + u.pathname,
            method: options?.method || input?.method || "GET",
            status: response?.status || 0,
            ms: performance.now() - start,
          });
      } catch {}
    }
  };
  function reportTiming() {
    const nav=performance.getEntriesByType("navigation")[0];
    if (!nav) return;
    send("performance", {
      dns:nav.domainLookupEnd-nav.domainLookupStart,
      connect:nav.connectEnd-nav.connectStart,
      firstByte:nav.responseStart-nav.requestStart,
      domReady:nav.domContentLoadedEventEnd,
      load:nav.loadEventEnd,
      paint:performance.getEntriesByName("first-contentful-paint")[0]?.startTime,
      resources:performance.getEntriesByType("resource").length
    });
  }
  if(document.readyState==="complete") reportTiming();
  else window.addEventListener("load",()=>setTimeout(reportTiming,100),{once:true});
  send("ready", { width: innerWidth, height: innerHeight, dpr: devicePixelRatio });
})();
