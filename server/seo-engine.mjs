import * as cheerio from "cheerio";
import { local } from "./db.mjs";
import { validateOutboundUrl } from "./net-guard.mjs";
import { fetchPublicDocument } from "./http-probe.mjs";
import { scrub } from "./inspect-utils.mjs";

async function safeFetchText(rawUrl, maxBytes = 200000, timeoutMs = 8000) {
  const safe = await validateOutboundUrl(rawUrl, { allowLoopback: local });
  const { response: res, url: finalUrl } = await fetchPublicDocument(safe.href, { allowLoopback: local, timeoutMs, headers: { "User-Agent": "WingOS-SEO-Inspector/2.0" } });
  let text = "";
  if (res.body && res.status >= 200 && res.status < 300) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    try {
      while (bytes < maxBytes) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      await reader.cancel().catch(() => {});
    }
  } else if (res.body) {
    await res.body.cancel().catch(() => {});
  }
  return {
    url: finalUrl,
    status: res.status,
    contentType: res.headers.get("content-type") || "",
    location: res.headers.get("location") || "",
    text,
    headers: res.headers,
  };
}

/**
 * Technical SEO analyzer powered by cheerio.
 * Checks on-page metadata, heading hierarchy, OG/Twitter tags, JSON-LD structured data,
 * image alt attributes, robots.txt, sitemap.xml, internal/broken links, HTTPS, and indexability.
 * Explicitly separates technical indexability from actual Google Search Console indexing status.
 */
export async function runDeepSeoAnalysis(rawUrl) {
  const safe = await validateOutboundUrl(rawUrl, { allowLoopback: local });
  const initialOrigin = safe.origin;
  const start = performance.now();

  // Fetch main HTML, robots.txt, and sitemap.xml concurrently to cut latency sharply.
  const [main, prefetchedRobots, prefetchedSitemap] = await Promise.all([
    safeFetchText(safe.href, 262144, 8000),
    safeFetchText(`${initialOrigin}/robots.txt`, 65536, 3000).catch((e) => ({ status: 0, text: "", error: e.message })),
    safeFetchText(`${initialOrigin}/sitemap.xml`, 131072, 3000).catch((e) => ({ status: 0, text: "", error: e.message })),
  ]);
  const fetchMs = Math.round(performance.now() - start);
  if (main.status < 200 || main.status >= 300) throw Error(`Target returned HTTP ${main.status}; use the final working page URL before running SEO.`);
  if (!main.contentType.toLowerCase().includes("html")) throw Error("SEO analysis requires an HTML page, not an API response or file.");
  const final = new URL(main.url);
  const origin = final.origin;

  // Reuse prefetched crawl files unless the main URL redirected to a different origin.
  const [robotsRes, sitemapRes] =
    origin === initialOrigin
      ? [prefetchedRobots, prefetchedSitemap]
      : await Promise.all([
          safeFetchText(`${origin}/robots.txt`, 65536, 3000).catch((e) => ({ status: 0, text: "", error: e.message })),
          safeFetchText(`${origin}/sitemap.xml`, 131072, 3000).catch((e) => ({ status: 0, text: "", error: e.message })),
        ]);

  const $ = cheerio.load(main.text || "");
  const title = $("title").first().text().trim();
  const description = $('meta[name="description"]').attr("content")?.trim() || "";
  const canonical = $('link[rel="canonical"]').attr("href")?.trim() || "";
  const robotsMeta = $('meta[name="robots"]').attr("content")?.trim() || "";
  const viewport = $('meta[name="viewport"]').attr("content")?.trim() || "";
  const lang = $("html").attr("lang")?.trim() || "";
  const charset = $("meta[charset]").attr("charset") || "";

  const og = {
    title: $('meta[property="og:title"]').attr("content")?.trim() || "",
    description: $('meta[property="og:description"]').attr("content")?.trim() || "",
    image: $('meta[property="og:image"]').attr("content")?.trim() || "",
    url: $('meta[property="og:url"]').attr("content")?.trim() || "",
    type: $('meta[property="og:type"]').attr("content")?.trim() || "",
  };
  const twitter = {
    card: $('meta[name="twitter:card"]').attr("content")?.trim() || "",
    title: $('meta[name="twitter:title"]').attr("content")?.trim() || "",
    description: $('meta[name="twitter:description"]').attr("content")?.trim() || "",
    image: $('meta[name="twitter:image"]').attr("content")?.trim() || "",
  };

  // Heading hierarchy outline & order skips
  const headings = [];
  const counts = [0, 0, 0, 0, 0, 0];
  let prevLevel = 0;
  const hierarchyIssues = [];
  $("h1,h2,h3,h4,h5,h6").each((_, el) => {
    const level = Number(el.tagName[1]);
    counts[level - 1]++;
    const text = $(el).text().trim().slice(0, 120);
    if (prevLevel > 0 && level > prevLevel + 1) {
      hierarchyIssues.push(`Skipped heading level from <h${prevLevel}> to <h${level}> ("${text}")`);
    }
    prevLevel = level;
    if (headings.length < 40) headings.push({ level, text });
  });

  // JSON-LD structured data parsing
  const structuredData = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const parsed = JSON.parse($(el).html() || "{}");
      structuredData.push({
        type: parsed["@type"] || (Array.isArray(parsed["@graph"]) ? "@graph" : "Object"),
        valid: true,
        context: parsed["@context"] || "",
      });
    } catch (e) {
      structuredData.push({ type: "Invalid JSON-LD", valid: false, error: e.message });
    }
  });

  // Images alt inspection
  const images = [];
  $("img").each((_, el) => {
    const src = $(el).attr("src") || "";
    const alt = $(el).attr("alt");
    if (images.length < 80) {
      images.push({
        src: scrub(src).slice(0, 200),
        hasAlt: alt !== undefined,
        altText: (alt || "").slice(0, 120),
      });
    }
  });

  // Links inventory & bounded broken-link probe (up to 8 internal same-origin links)
  const internalLinks = new Set();
  const externalLinks = new Set();
  $("a[href]").each((_, el) => {
    const rawHref = ($(el).attr("href") || "").trim();
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) return;
    try {
      const abs = new URL(rawHref, final.href);
      if (abs.origin === origin) internalLinks.add(abs.origin + abs.pathname);
      else if (["http:", "https:"].includes(abs.protocol)) externalLinks.add(abs.href);
    } catch {}
  });

  const brokenLinks = [];
  const sampleInternal = [...internalLinks].filter((l) => l !== final.origin + final.pathname).slice(0, 5);
  await Promise.all(
    sampleInternal.map(async (linkUrl) => {
      try {
        const res = await fetch(linkUrl, {
          method: "HEAD",
          redirect: "manual",
          signal: AbortSignal.timeout(2500),
        });
        if (res.status >= 400) {
          brokenLinks.push({ url: linkUrl, status: res.status });
        }
      } catch (e) {
        brokenLinks.push({ url: linkUrl, status: 0, error: "Unreachable" });
      }
    }),
  );

  const robotsHasDisallowAll = /^Disallow:\s*\/\s*$/im.test(robotsRes.text || "");
  const metaNoindex = /noindex/i.test(robotsMeta);
  const xRobotsNoindex = /noindex/i.test(main.headers?.get("x-robots-tag") || "");
  const sitemapUrlCount = ((sitemapRes.text || "").match(/<loc>/gi) || []).length;

  const h1Count = counts[0];
  const missingAltCount = images.filter((i) => !i.hasAlt).length;
  const isHttps = safe.protocol === "https:";
  const technicallyIndexable =
    main.status >= 200 &&
    main.status < 300 &&
    !metaNoindex &&
    !xRobotsNoindex &&
    !robotsHasDisallowAll;

  // Build explicit SEO issue objects
  const issues = [];
  const addIssue = (id, titleTxt, severity, evidence, explanation, fix) =>
    issues.push({ id, title: titleTxt, severity, url: safe.href, evidence, explanation, fix });

  if (!title) addIssue("seo-no-title", "Missing <title> tag", "high", "No <title> found in HTML.", "Search engines use the title as the main clickable result heading.", "Add a concise, unique <title> (30–60 chars).");
  else if (title.length < 20 || title.length > 65) addIssue("seo-title-len", "Suboptimal <title> length", "low", `Title length is ${title.length} chars ("${title}").`, "Titles outside 20–65 chars may be truncated or lack context in search results.", "Tune the title to ~45–60 descriptive characters.");

  if (!description) addIssue("seo-no-desc", "Missing meta description", "medium", 'No <meta name="description"> tag present.', "Search engines often pull random page text when a meta description is absent.", "Add a clear 120–160 character description summarizing the page value.");
  else if (description.length < 50 || description.length > 170) addIssue("seo-desc-len", "Meta description length needs tuning", "low", `Observed ${description.length} characters.`, "Short descriptions under-explain; >160 chars typically get truncated.", "Aim for 120–160 characters.");

  if (h1Count === 0) addIssue("seo-no-h1", "Missing primary <h1> heading", "medium", "0 <h1> elements found.", "Pages should expose one clear primary topic heading for accessibility and SEO.", "Add a single semantic <h1> describing the page.");
  if (h1Count > 1) addIssue("seo-multi-h1", "Multiple <h1> headings detected", "low", `${h1Count} <h1> elements observed.`, "Multiple top-level headings can dilute document outline hierarchy.", "Keep one primary <h1> and demote secondary section headers to <h2>.");
  if (hierarchyIssues.length > 0) addIssue("seo-heading-skip", "Heading hierarchy skips levels", "low", hierarchyIssues[0], "Jumping from e.g. <h1> straight to <h3> hurts screen-reader navigation.", "Adjust heading tags so levels descend sequentially (h1 -> h2 -> h3).");
  if (!canonical) addIssue("seo-no-canonical", "Missing canonical URL tag", "medium", 'No <link rel="canonical"> found.', "Duplicate URL variants (query params/slashes) can split ranking signals.", "Add a self-referencing <link rel=\"canonical\" href=\"...\">.");
  if (!viewport) addIssue("seo-no-viewport", "Missing mobile viewport meta tag", "high", 'No <meta name="viewport"> present.', "Mobile rendering fails to scale properly without viewport configuration.", 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.');
  if (!lang) addIssue("seo-no-lang", "Missing HTML lang attribute", "low", "<html> lacks a lang attribute.", "Screen readers and search engines rely on lang to identify content language.", 'Add lang="en" (or the appropriate locale) to <html>.');
  if (!og.title || !og.image) addIssue("seo-og-incomplete", "Incomplete Open Graph social metadata", "low", `og:title=${Boolean(og.title)}, og:image=${Boolean(og.image)}`, "Shared links on Slack, WhatsApp, X, and LinkedIn show poorer previews.", "Add og:title, og:description, og:image, and twitter:card meta tags.");
  if (missingAltCount > 0) addIssue("seo-img-alt", `${missingAltCount} image(s) missing alt attribute`, "medium", `${missingAltCount}/${images.length} <img> elements lack alt.`, "Images without alt hurt accessibility and image search discovery.", 'Add descriptive alt="..." or alt="" for decorative images.');
  if (robotsRes.status !== 200) addIssue("seo-no-robots", "robots.txt not accessible", "low", `GET /robots.txt returned HTTP ${robotsRes.status || 0}.`, "Explicit robots rules clarify crawl directives and sitemap discovery.", "Serve a valid /robots.txt referencing your sitemap.");
  if (sitemapRes.status !== 200) addIssue("seo-no-sitemap", "sitemap.xml not found", "low", `GET /sitemap.xml returned HTTP ${sitemapRes.status || 0}.`, "XML sitemaps help crawlers discover canonical URLs efficiently.", "Generate and expose /sitemap.xml containing indexable URLs.");
  if (robotsHasDisallowAll || metaNoindex || xRobotsNoindex) addIssue("seo-blocked-index", "Page blocks search indexing", "critical", `robotsDisallowAll=${robotsHasDisallowAll}, metaNoindex=${metaNoindex}, xRobotsNoindex=${xRobotsNoindex}`, "Search engines are instructed not to index this page.", "Remove noindex / Disallow: / if this page should appear in search.");
  if (brokenLinks.length > 0) addIssue("seo-broken-links", `${brokenLinks.length} broken internal link(s) sampled`, "high", brokenLinks.map((b) => `${b.url} (${b.status})`).join(", "), "Broken links waste crawl budget and break user navigation.", "Fix or remove dead internal links.");
  if (!isHttps && !safe.hostname.includes("localhost") && safe.hostname !== "127.0.0.1") addIssue("seo-no-https", "Site not served over HTTPS", "high", `Protocol is ${safe.protocol}`, "HTTPS is required for user trust and modern ranking signals.", "Enable TLS/HTTPS and redirect HTTP traffic permanently.");

  // Compute transparent technical SEO score from checked rules
  const checks = [
    Boolean(title),
    Boolean(description),
    h1Count === 1,
    Boolean(canonical),
    Boolean(viewport),
    Boolean(lang),
    Boolean(og.title && og.image),
    missingAltCount === 0,
    robotsRes.status === 200,
    sitemapRes.status === 200,
    technicallyIndexable,
    brokenLinks.length === 0,
  ];
  const score = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  return {
    observedAt: Date.now(),
    url: safe.href,
    status: main.status,
    fetchMs,
    score,
    redirectLocation: main.location ? scrub(main.location) : "",
    isHttps,
    meta: { title, titleLength: title.length, description, descriptionLength: description.length, canonical, robotsMeta, viewport, lang, charset },
    social: { og, twitter },
    headings: { count: counts.reduce((sum, n) => sum + n, 0), counts, h1Count, outline: headings, hierarchyIssues },
    structuredData,
    images: { total: images.length, missingAltCount, list: images.slice(0, 40) },
    links: { internalCount: internalLinks.size, externalCount: externalLinks.size, sampledBroken: brokenLinks },
    crawlFiles: {
      robotsTxt: { status: robotsRes.status || 0, blocksAll: robotsHasDisallowAll, preview: (robotsRes.text || "").slice(0, 600) },
      sitemapXml: { status: sitemapRes.status || 0, urlCount: sitemapUrlCount },
    },
    indexability: {
      technicalStatus: technicallyIndexable ? "Indexable (Technical Checks Passed)" : "Blocked or Non-2xx",
      googleSearchConsole: "Unavailable — Connect authorized Google Search Console OAuth to view actual indexing & search performance.",
    },
    issues,
  };
}

function extractFontsFromHtml($, pageUrl) {
  const fonts = new Map();
  const addFont = (rawName, source) => {
    const clean = String(rawName || "")
      .replace(/['"`]/g, "")
      .split(":")[0]
      .replace(/\+/g, " ")
      .trim();
    if (!clean || clean.length > 60) return;
    if (/^(inherit|initial|unset|revert|sans-serif|serif|monospace|cursive|fantasy|system-ui|-apple-system|BlinkMacSystemFont|ui-sans-serif|ui-serif|ui-monospace|var\()/i.test(clean)) return;
    if (!fonts.has(clean)) fonts.set(clean, { name: clean, source });
  };

  $('link[href*="fonts.googleapis.com"], link[href*="fonts.bunny.net"], link[href*="fontshare.com"]').each((_, el) => {
    const href = $(el).attr("href") || "";
    try {
      const u = new URL(href, pageUrl);
      const fams = [...u.searchParams.getAll("family"), ...u.searchParams.getAll("f[]")];
      for (const f of fams) addFont(f, u.hostname.includes("google") ? "Google Fonts" : u.hostname);
    } catch {}
  });

  $("style").each((_, el) => {
    const css = $(el).html() || "";
    for (const m of css.matchAll(/font-family\s*:\s*([^;}{]+)/gi)) {
      const parts = m[1].split(",").slice(0, 2);
      for (const p of parts) addFont(p, "Inline CSS");
    }
    for (const m of css.matchAll(/@font-face\s*{[^}]*font-family\s*:\s*([^;}{]+)/gi)) {
      addFont(m[1], "@font-face");
    }
  });

  $("[style*='font-family']").each((_, el) => {
    const st = $(el).attr("style") || "";
    for (const m of st.matchAll(/font-family\s*:\s*([^;]+)/gi)) {
      addFont(m[1].split(",")[0], "Inline style");
    }
  });

  return [...fonts.values()];
}

export function parseSinglePageContent(html, pageUrl, status) {
  const $ = cheerio.load(html || "");
  const u = new URL(pageUrl);
  const title = $("title").first().text().trim();
  const description = $('meta[name="description"]').attr("content")?.trim() || "";
  const canonical = $('link[rel="canonical"]').attr("href")?.trim() || "";

  const headings = [];
  const headingCounts = { h1: 0, h2: 0, h3: 0, h4: 0, h5: 0, h6: 0 };
  $("h1,h2,h3,h4,h5,h6").each((_, el) => {
    const tag = el.tagName.toLowerCase();
    headingCounts[tag] = (headingCounts[tag] || 0) + 1;
    const text = $(el).text().replace(/\s+/g, " ").trim().slice(0, 180);
    if (text && headings.length < 60) headings.push({ tag, level: Number(tag[1]), text });
  });

  const images = [];
  const seenImg = new Set();
  $("img").each((_, el) => {
    const raw = ($(el).attr("src") || $(el).attr("data-src") || "").trim();
    if (!raw || raw.startsWith("data:")) return;
    let abs = raw;
    try { abs = new URL(raw, pageUrl).href; } catch { return; }
    if (!/^https?:\/\//i.test(abs) || seenImg.has(abs)) return;
    seenImg.add(abs);
    const alt = $(el).attr("alt");
    if (images.length < 60) {
      images.push({
        url: abs,
        name: abs.split("?")[0].split("/").filter(Boolean).pop() || "image",
        alt: (alt || "").trim().slice(0, 140),
        missingAlt: alt === undefined || !alt.trim(),
      });
    }
  });

  const fonts = extractFontsFromHtml($, pageUrl);

  const tagCounts = Object.create(null);
  const elements = [], assets = [];
  $("*").each((_, el) => {
    const tag = el.tagName;
    tagCounts[tag] = (tagCounts[tag] || 0) + 1;
    if (elements.length < 200) elements.push({ tag, depth: Math.min($(el).parents().length, 18) });
    if (assets.length >= 160 || !["script","link","img","audio","video","source"].includes(tag)) return;
    if (tag === "link" && !/stylesheet|preload|icon|manifest/i.test($(el).attr("rel") || "")) return;
    const raw = $(el).attr(tag === "link" ? "href" : "src");
    if (!raw) return;
    try {
      const src = new URL(raw, pageUrl);
      if (/^https?:$/.test(src.protocol) && !src.username && !src.password)
        assets.push({ tag, url: (src.origin + src.pathname).slice(0, 900) });
    } catch {}
  });

  // Clone and strip non-content chrome to extract real body text preview
  const $body = cheerio.load(html || "");
  $body("script,style,noscript,svg,iframe,nav,footer,header").remove();
  const paragraphs = [];
  $body("p,li").each((_, el) => {
    const t = $body(el).text().replace(/\s+/g, " ").trim();
    if (t.length >= 28 && paragraphs.length < 6) paragraphs.push(t.slice(0, 260));
  });
  const bodyText = $body("body").text().replace(/\s+/g, " ").trim();
  const wordCount = bodyText ? bodyText.split(/\s+/).length : 0;

  const internalLinks = new Set();
  $("a[href]").each((_, el) => {
    const raw = ($(el).attr("href") || "").trim();
    if (!raw || raw.startsWith("#") || raw.startsWith("mailto:") || raw.startsWith("tel:")) return;
    try {
      const link = new URL(raw, pageUrl);
      if (link.origin === u.origin && !/\.(png|jpe?g|webp|gif|svg|pdf|zip|css|js|ico|woff2?)$/i.test(link.pathname)) {
        link.hash = "";
        link.search = "";
        internalLinks.add(link.href);
      }
    } catch {}
  });

  return {
    url: pageUrl,
    path: u.pathname || "/",
    status,
    title,
    description,
    canonical,
    wordCount,
    headingCounts,
    headings,
    tagCounts, elements, assets,
    fonts,
    images,
    excerpt: paragraphs,
    discoveredLinks: [...internalLinks].slice(0, 200),
  };
}

export async function analyzeSiteContent(rawUrl, { single = false } = {}) {
  const start = performance.now();
  const safe = await validateOutboundUrl(rawUrl, { allowLoopback: local });
  const home = await safeFetchText(safe.href, 262144, 9000);
  const documentMs = Math.round(performance.now() - start);
  if (home.status < 200 || home.status >= 300) {
    throw Error(`Target returned HTTP ${home.status}.`);
  }
  if (!home.contentType.toLowerCase().includes("html")) {
    throw Error("Content audit requires an HTML webpage.");
  }

  const origin = new URL(home.url).origin;
  const homeParsed = parseSinglePageContent(home.text, home.url, home.status);
  const visited = new Set([home.url.replace(/\/+$/, "")]);
  const pages = [homeParsed];
  const queue = [];
  function discover(page) {
    for (const link of page.discoveredLinks || []) {
      if (visited.size >= 30) break;
      const url = new URL(link,home.url);
      const key = url.href.replace(/\/+$/, "");
      if (url.origin !== origin || url.search || url.hash || visited.has(key)) continue;
      visited.add(key);
      queue.push(url.href);
    }
  }
  if (!single) discover(homeParsed);
  const complete = new Set([home.url]);
  while (queue.length && performance.now()-start < 18000) {
    await Promise.all(queue.splice(0,4).map(async link => {
      try {
        const res = await safeFetchText(link,200000,6000);
        if (new URL(res.url).origin !== origin || complete.has(res.url) || res.status < 200 || res.status >= 300 ||
            !res.contentType.toLowerCase().includes("html")) return;
        const page = parseSinglePageContent(res.text,res.url,res.status);
        complete.add(res.url);
        pages.push(page);
        discover(page);
      } catch { /* Leave unreachable links listed as discovered only. */ }
    }));
  }

  // Aggregate unique fonts & images across all crawled pages
  const fontMap = new Map();
  const imgMap = new Map();
  for (const p of pages) {
    for (const f of p.fonts) {
      const existing = fontMap.get(f.name) || { name: f.name, source: f.source, pages: [] };
      if (!existing.pages.includes(p.path)) existing.pages.push(p.path);
      fontMap.set(f.name, existing);
    }
    for (const img of p.images) {
      if (!imgMap.has(img.url)) {
        imgMap.set(img.url, { ...img, page: p.path });
      }
    }
  }

  return {
    origin,
    scannedAt: Date.now(),
    totalPages: pages.length,
    documentMs,
    policy: {
      frameOptions: home.headers.get("x-frame-options"),
      ancestors: home.headers.get("content-security-policy")?.match(/(?:^|;)\s*frame-ancestors\s+([^;]+)/i)?.[1] || null,
      hsts: !!home.headers.get("strict-transport-security"),
      csp: !!home.headers.get("content-security-policy"),
    },
    pages,
    allFonts: [...fontMap.values()],
    allImages: [...imgMap.values()],
  };
}
