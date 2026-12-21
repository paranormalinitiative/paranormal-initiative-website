const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "instance-data.ec2.internal",
  "100.100.100.200",
  "169.254.169.254"
]);

function isPrivateIpv4(hostname) {
  const parts = String(hostname || "").split(".").map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) || a === 192 && b === 168 ||
    (a === 172 && b >= 16 && b <= 31) || (a === 198 && (b === 18 || b === 19));
}

function isPrivateIpv6(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  const mappedIpv4 = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  return host === "::1" || host === "0:0:0:0:0:0:0:1" || host === "::" ||
    host.startsWith("fe80:") || host.startsWith("fc") || host.startsWith("fd") ||
    Boolean(mappedIpv4 && isPrivateIpv4(mappedIpv4[1]));
}

export function isSafePreviewUrl(value) {
  let url;
  try { url = new URL(String(value || "")); } catch { return { ok: false, error: "The link is not a valid URL." }; }
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!/^https?:$/.test(url.protocol)) return { ok: false, error: "Only HTTP and HTTPS links can be previewed." };
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost") || hostname.endsWith(".internal") || hostname.endsWith(".local")) {
    return { ok: false, error: "Private and local network links cannot be previewed." };
  }
  if (isPrivateIpv4(hostname) || isPrivateIpv6(hostname)) return { ok: false, error: "Private and local network links cannot be previewed." };
  if (url.username || url.password) return { ok: false, error: "Credential-bearing links cannot be previewed." };
  if (url.port && url.port !== "80" && url.port !== "443") return { ok: false, error: "Links on custom ports cannot be previewed." };
  return { ok: true, url };
}

function decodeHtml(value) {
  return String(value || "")
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code) => {
      const parsed = /^x/i.test(code) ? parseInt(code.slice(1), 16) : parseInt(code, 10);
      return Number.isFinite(parsed) ? String.fromCodePoint(Math.min(parsed, 0x10ffff)) : "";
    })
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">");
}

function cleanText(value, limit = 500) {
  return decodeHtml(String(value || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim()).slice(0, limit);
}

function firstMeta(html, names) {
  const wanted = names.map(name => name.toLowerCase());
  const pattern = /<meta\b[^>]*>/gi;
  let match;
  while ((match = pattern.exec(html))) {
    const tag = match[0];
    const name = (tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i) || [])[1];
    if (!name || !wanted.includes(name.toLowerCase())) continue;
    return (tag.match(/\bcontent\s*=\s*["']([^"']*)["']/i) || [])[1] || "";
  }
  return "";
}

function attributeValue(tag, name) {
  const match = String(tag || "").match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i"));
  return match?.[1] || "";
}

function firstLinkedPreviewImage(html, sourceUrl) {
  const linkPattern = /<link\b[^>]*>/gi;
  const preferredRels = ["image_src", "apple-touch-icon", "apple-touch-icon-precomposed", "icon"];
  const candidates = [];
  let match;
  while ((match = linkPattern.exec(String(html || "")))) {
    const tag = match[0];
    const rel = attributeValue(tag, "rel").toLowerCase();
    const href = safeResolvedUrl(attributeValue(tag, "href"), sourceUrl);
    if (!href) continue;
    const priority = preferredRels.findIndex(value => rel.split(/\s+/).includes(value));
    if (priority >= 0) candidates.push({ priority, href });
  }
  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.href || "";
}

function firstContentPreviewImage(html, sourceUrl) {
  const imagePattern = /<img\b[^>]*>/gi;
  const candidates = [];
  let match;
  while ((match = imagePattern.exec(String(html || "")))) {
    const tag = match[0];
    const raw = attributeValue(tag, "src") || attributeValue(tag, "data-src") || attributeValue(tag, "data-lazy-src");
    const href = safeResolvedUrl(raw, sourceUrl);
    if (!href) continue;
    const context = `${raw} ${attributeValue(tag, "alt")}`.toLowerCase();
    const dimensions = ["width", "height"].map(name => Number(attributeValue(tag, name))).filter(Number.isFinite);
    if (dimensions.some(value => value > 0 && value < 32)) continue;
    let score = 0;
    if (/(logo|brand|hero|cover|banner|social|share|preview|feature)/i.test(context)) score += 10;
    if (dimensions.some(value => value >= 320)) score += 2;
    candidates.push({ score, order: candidates.length, href });
  }
  candidates.sort((a, b) => b.score - a.score || a.order - b.order);
  return candidates[0]?.href || "";
}

function safeResolvedUrl(value, sourceUrl) {
  if (!value) return "";
  let candidate = "";
  try { candidate = new URL(decodeHtml(value), sourceUrl).toString(); } catch { return ""; }
  return isSafePreviewUrl(candidate).ok ? candidate : "";
}

function extractVideoSource(html, sourceUrl) {
  const metaCandidates = [
    firstMeta(html, ["og:video:secure_url"]),
    firstMeta(html, ["og:video:url"]),
    firstMeta(html, ["og:video"]),
    firstMeta(html, ["twitter:player:stream"])
  ];
  const metaType = firstMeta(html, ["og:video:type", "twitter:player:stream:content_type"]);
  for (const candidate of metaCandidates) {
    const url = safeResolvedUrl(candidate, sourceUrl);
    if (url) return { url, contentType: String(metaType || "").split(";", 1)[0].trim().toLowerCase() };
  }

  const sourcePattern = /<(?:video|source)\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = sourcePattern.exec(html))) {
    const url = safeResolvedUrl(match[1], sourceUrl);
    if (!url) continue;
    const type = (match[0].match(/\btype\s*=\s*["']([^"']+)["']/i) || [])[1] || "";
    return { url, contentType: String(type).split(";", 1)[0].trim().toLowerCase() };
  }

  // Some older research pages expose the movie only as a linked file or a
  // JavaScript-configured source, without Open Graph metadata or a <source>
  // element. Keep this bounded and extension-based so arbitrary page text is
  // never treated as executable or embeddable content.
  const filePattern = /(?:https?:\/\/|(?:\.\.\/|\.\/|\/)|(?:[a-z0-9._-]+\/)+)[^"'<>\s\\]+?\.(?:mp4|m4v|webm|mov|ogv)(?:\?[^"'<>\s\\]*)?/gi;
  while ((match = filePattern.exec(String(html || "").replaceAll("\\/", "/")))) {
    const url = safeResolvedUrl(String(match[0]).replace(/[),.;]+$/, ""), sourceUrl);
    if (!url) continue;
    const extension = (url.match(/\.([a-z0-9]+)(?:[?#]|$)/i) || [])[1]?.toLowerCase() || "";
    const contentType = {
      mp4: "video/mp4",
      m4v: "video/mp4",
      webm: "video/webm",
      mov: "video/quicktime",
      ogv: "video/ogg"
    }[extension] || "";
    return { url, contentType };
  }
  return { url: "", contentType: "" };
}

function defaultPreviewTitle(url) {
  const lastSegment = String(url.pathname || "").split("/").filter(Boolean).pop() || "";
  try {
    const decoded = decodeURIComponent(lastSegment).replace(/[-_]+/g, " ").trim();
    if (decoded) return decoded.slice(0, 180);
  } catch {}
  return url.hostname;
}

function isInteractiveExternalPage(html, title, description, image) {
  // A normal external article may have no Open Graph image or video source,
  // but a script-driven page can still be useful when opened in context. Only
  // offer the iframe fallback when the bounded response contains both scripts
  // and meaningful page metadata; direct media extraction remains preferred.
  return /<script\b/i.test(String(html || "")) && Boolean(title || description || image);
}

export function parsePreviewHtml(html, sourceUrl) {
  const safe = isSafePreviewUrl(sourceUrl);
  if (!safe.ok) return null;
  const title = cleanText(firstMeta(html, ["og:title", "twitter:title"]) || ((html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || ""), 180);
  const description = cleanText(firstMeta(html, ["og:description", "twitter:description", "description"]), 320);
  // Many small, hand-built sites omit og:image but publish a real logo via
  // favicon/apple-touch-icon or their first meaningful image. Use those
  // bounded, same-origin-relative candidates before declaring the preview
  // image unavailable. The client still loads the image directly from the
  // public source; TPI does not proxy arbitrary external media.
  const rawImage = firstMeta(html, ["og:image", "twitter:image"]);
  let imageCandidate = "";
  try { imageCandidate = rawImage ? new URL(rawImage, safe.url).toString() : ""; } catch {}
  const image = isSafePreviewUrl(imageCandidate).ok
    ? imageCandidate
    : firstLinkedPreviewImage(html, safe.url.toString()) || firstContentPreviewImage(html, safe.url.toString());
  const video = extractVideoSource(html, safe.url.toString());
  const interactive = !video.url && isInteractiveExternalPage(html, title, description, image);
  return {
    url: safe.url.toString(),
    title: title || (video.url ? defaultPreviewTitle(safe.url) : safe.url.hostname),
    description,
    image,
    host: safe.url.hostname,
    fetched: Boolean(title || description || image || video.url),
    ...(video.url
      ? { provider: "external-video", videoUrl: video.url, videoContentType: video.contentType }
      : interactive ? { provider: "external-page", interactive: true } : {})
  };
}

export function youtubeVideoId(value) {
  const safe = isSafePreviewUrl(value);
  if (!safe.ok || safe.url.protocol !== "https:") return "";
  const host = safe.url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  const path = safe.url.pathname.replace(/\/+$/, "");
  let id = "";
  if (host === "youtu.be") id = path.split("/")[1] || "";
  else if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
    if (path === "/watch") id = safe.url.searchParams.get("v") || "";
    else if (/^\/(?:shorts|embed|live)\//.test(path)) id = path.split("/")[2] || "";
  }
  return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : "";
}

function youtubeFallbackPreview(url, videoId, metadata = {}) {
  const thumbnail = String(metadata.thumbnail_url || "");
  const thumbnailHost = (() => {
    try { return new URL(thumbnail).hostname.toLowerCase(); } catch { return ""; }
  })();
  return {
    url: url.toString(),
    title: cleanText(metadata.title || "YouTube video", 180),
    description: metadata.author_name ? `Video by ${cleanText(metadata.author_name, 120)}` : "Watch this video in the Community Feed.",
    image: ["i.ytimg.com", "img.youtube.com"].includes(thumbnailHost) ? thumbnail : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    host: "youtube.com",
    fetched: Boolean(metadata.title),
    provider: "youtube",
    videoId,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`
  };
}

async function fetchYouTubePreview(url, videoId, options = {}) {
  if (options.env?.TPI_ENV === "local" && options.env?.TPI_LOCAL_ONLY === "1") {
    return { ok: true, preview: youtubeFallbackPreview(url, videoId) };
  }
  const controller = new AbortController();
  const timeoutMs = Number.isInteger(options.timeoutMs) ? options.timeoutMs : 3500;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const endpoint = new URL("https://www.youtube.com/oembed");
    endpoint.searchParams.set("url", url.toString());
    endpoint.searchParams.set("format", "json");
    const response = await (options.fetcher || fetch)(endpoint.toString(), {
      method: "GET",
      redirect: "error",
      signal: controller.signal,
      headers: { "Accept": "application/json", "User-Agent": "TPI-Link-Preview/1.0" }
    });
    if (!response.ok) return { ok: true, preview: youtubeFallbackPreview(url, videoId) };
    const metadata = await response.json().catch(() => ({}));
    return { ok: true, preview: youtubeFallbackPreview(url, videoId, metadata) };
  } catch {
    return { ok: true, preview: youtubeFallbackPreview(url, videoId) };
  } finally {
    clearTimeout(timer);
  }
}

async function readBoundedText(response, maxBytes) {
  if (!response.body || !response.body.getReader) return (await response.text()).slice(0, maxBytes);
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (total < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = value || new Uint8Array();
    const remaining = maxBytes - total;
    const clipped = chunk.byteLength > remaining ? chunk.slice(0, remaining) : chunk;
    chunks.push(clipped);
    total += clipped.byteLength;
    if (clipped.byteLength < chunk.byteLength) break;
  }
  try { await reader.cancel(); } catch {}
  const bytes = new Uint8Array(total);
  let offset = 0;
  chunks.forEach(chunk => { bytes.set(chunk, offset); offset += chunk.byteLength; });
  return new TextDecoder().decode(bytes);
}

export async function fetchExternalLinkPreview(value, options = {}) {
  const initial = isSafePreviewUrl(value);
  if (!initial.ok) return { ok: false, status: 400, error: initial.error };
  const youtubeId = youtubeVideoId(initial.url.toString());
  if (youtubeId) return fetchYouTubePreview(initial.url, youtubeId, options);
  if (options.env?.TPI_ENV === "local" && options.env?.TPI_LOCAL_ONLY === "1") {
    return { ok: false, status: 503, error: "External link previews are disabled in local development." };
  }
  const maxRedirects = Number.isInteger(options.maxRedirects) ? options.maxRedirects : 3;
  const timeoutMs = Number.isInteger(options.timeoutMs) ? options.timeoutMs : 3500;
  const maxBytes = Number.isInteger(options.maxBytes) ? options.maxBytes : 512 * 1024;
  let current = initial.url;
  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await (options.fetcher || fetch)(current.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1", "User-Agent": "TPI-Link-Preview/1.0" }
      });
    } catch (error) {
      clearTimeout(timer);
      return { ok: false, status: 502, error: error?.name === "AbortError" ? "The preview request timed out." : "The linked page could not be reached." };
    }
    clearTimeout(timer);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      if (redirectCount >= maxRedirects) return { ok: false, status: 502, error: "The linked page redirected too many times." };
      const location = response.headers.get("Location");
      let nextValue = "";
      try { nextValue = location ? new URL(location, current).toString() : ""; } catch {}
      const next = isSafePreviewUrl(nextValue);
      if (!next.ok) return { ok: false, status: 400, error: next.error };
      current = next.url;
      continue;
    }
    if (!response.ok) return { ok: false, status: response.status, error: "The linked page did not return a previewable response." };
    const contentType = String(response.headers.get("Content-Type") || "").toLowerCase();
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
      const mediaType = contentType.split(";", 1)[0].trim();
      if (mediaType.startsWith("video/")) {
        return {
          ok: true,
          preview: {
            url: current.toString(),
            title: defaultPreviewTitle(current),
            description: "",
            image: "",
            host: current.hostname,
            fetched: true,
            provider: "external-video",
            videoUrl: current.toString(),
            videoContentType: mediaType
          }
        };
      }
      return { ok: true, preview: { url: current.toString(), title: current.hostname, description: "", image: "", host: current.hostname, fetched: false } };
    }
    const html = await readBoundedText(response, maxBytes);
    return { ok: true, preview: parsePreviewHtml(html, current.toString()) };
  }
  return { ok: false, status: 502, error: "The linked page could not be previewed." };
}
