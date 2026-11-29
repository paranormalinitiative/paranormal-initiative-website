// TPI-NOVA-004R6E: authoritative Nova document → publication HTML.
//
// Publication HTML is produced on the server from the exact approved Nova
// version. This module is that single deterministic conversion. It mirrors
// content-editor-nova-convert.js, the browser converter used by the Content
// Editor and the Nova Editorial Workspace preview, so an article cannot render
// one way while being reviewed and another way once published. The browser file
// is intentionally left untouched (earlier Nova acceptance evidence evaluates
// its source); the R6E verifier proves byte-identical output against it so the
// two implementations can never drift into inconsistent renderers.
//
// Only the approved Nova formatting set is emitted: paragraphs, headings h1-h3,
// bold, italic, underline, bounded text styles, links, images, bullet and ordered lists,
// blockquotes, horizontal rules and simple tables. Text and image attributes are escaped, so
// Contributor content can never execute inside the Education Center.

function escapeText(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttribute(value) {
  return escapeText(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Images are portable Nova content. Keep the source restricted to ordinary
// web URLs, same-origin paths, and non-executable raster data URLs. SVG data
// URLs are intentionally excluded because an SVG can carry active content.
export function safeImageSrc(rawSrc) {
  const value = String(rawSrc || "").trim();
  if (!value || /[\u0000-\u0020"'<>]/.test(value)) return null;
  if (/^https?:\/\//i.test(value)) return value;
  if (/^\/(?!\/)/.test(value)) return value;
  if (/^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/i.test(value)) return value;
  return null;
}

// TPI-NOVA-005B2A: only these href schemes may reach publication HTML. Anything
// else (javascript:, data:, unknown schemes) is dropped to plain text.
const SAFE_HREF_SCHEMES = /^(https?:|mailto:|tel:)/i;
const BOOKMARK_NAME = /^[A-Za-z\u4e00-\u9fff_][\w\u4e00-\u9fff]*$/;

export function safeHref(href) {
  const value = String(href || "").trim();
  if (value.startsWith("#")) {
    const name = value.slice(1);
    return BOOKMARK_NAME.test(name) && name.length <= 80 ? value : null;
  }
  return SAFE_HREF_SCHEMES.test(value) && !/[\u0000-\u001f\s]/.test(value) ? value : null;
}

// Stable DOM id for a bookmark name. The name is lowercased for case-insensitive
// uniqueness and every non-ASCII-alphanumeric character is encoded, so no raw
// user text reaches an attribute.
export function bookmarkDomId(name) {
  return "nova-bm-" + String(name).toLowerCase().replace(/[^a-z0-9_-]/g, c => "_" + c.codePointAt(0).toString(16) + "_");
}

function textStyleCss(attrs = {}) {
  const css = [];
  const fonts = new Set(["Georgia", "Arial", "Calibri", "Garamond", "Inter", "Times New Roman"]);
  const sizes = new Set(["11px", "12px", "14px", "16px", "17px", "18px", "20px", "24px", "28px", "32px", "40px"]);
  if (fonts.has(String(attrs.fontFamily || ""))) css.push(`font-family:${attrs.fontFamily}`);
  if (sizes.has(String(attrs.fontSize || ""))) css.push(`font-size:${attrs.fontSize}`);
  if (/^#[0-9a-f]{6}$/i.test(String(attrs.color || ""))) css.push(`color:${attrs.color}`);
  if (/^#[0-9a-f]{6}$/i.test(String(attrs.backgroundColor || ""))) css.push(`background-color:${attrs.backgroundColor}`);
  return css.join(";");
}

function blockStyle(node) {
  const align = ["left", "center", "right", "justify"].includes(node.attrs && node.attrs.textAlign) ? node.attrs.textAlign : "";
  const indent = value => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? Math.max(0, Math.min(288, Math.round(parsed))) : 0;
  };
  const styles = [
    align ? `text-align:${align}` : "",
    indent(node.attrs && node.attrs.indentLeft) > 0 ? `margin-left:${indent(node.attrs && node.attrs.indentLeft)}px` : "",
    indent(node.attrs && node.attrs.indentRight) > 0 ? `margin-right:${indent(node.attrs && node.attrs.indentRight)}px` : ""
  ].filter(Boolean);
  return styles.length ? ` style="${styles.join(";")}"` : "";
}

const TABLE_AUTOFIT = new Set(["fixed", "contents", "window"]);
const TABLE_ALIGNMENTS = new Set(["left", "center", "right"]);
const TABLE_BORDER_STYLES = new Set(["none", "solid", "dashed", "dotted"]);
const TABLE_STYLE_PRESETS = new Set(["plain", "grid", "striped", "accent"]);
const CELL_VERTICAL_ALIGNMENTS = new Set(["top", "middle", "bottom"]);
const safeNumber = (value, min, max) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, Math.round(parsed))) : null;
};
const safeColor = value => /^#[0-9a-f]{6}$/i.test(String(value || "")) ? String(value).toLowerCase() : null;
const safeEnum = (value, values) => typeof value === "string" && values.has(value) ? value : null;

function tableAttributes(node) {
  const attrs = node.attrs || {};
  const widthPx = safeNumber(attrs.widthPx, 40, 1600);
  const widthPct = safeNumber(attrs.widthPct, 10, 100);
  // TipTap's table cell minimum width is 40px. Older Nova documents can
  // carry that value as a table width even though Nova's editor displays the
  // table at the document width. Treat that sentinel as the default window
  // width so publication cannot collapse a full table into a 40px column.
  const defaultWindowWidth = widthPx === 40 && !widthPct;
  const effectiveWidthPx = defaultWindowWidth ? null : widthPx;
  const autoFit = safeEnum(attrs.autoFit, TABLE_AUTOFIT);
  const alignment = safeEnum(attrs.alignment, TABLE_ALIGNMENTS);
  const indentLeft = safeNumber(attrs.indentLeft, 0, 288) || 0;
  const stylePreset = safeEnum(attrs.stylePreset, TABLE_STYLE_PRESETS);
  const borderStyle = safeEnum(attrs.borderStyle, TABLE_BORDER_STYLES);
  const borderWidth = safeNumber(attrs.borderWidth, 0, 6) ?? 1;
  const borderColor = safeColor(attrs.borderColor);
  const styles = [
    effectiveWidthPx ? `width:${effectiveWidthPx}px` : widthPct ? `width:${widthPct}%` : defaultWindowWidth ? "width:100%" : "",
    autoFit === "fixed" ? "table-layout:fixed" : autoFit === "contents" ? "table-layout:auto" : "",
    alignment === "center" ? "margin-left:auto;margin-right:auto" : alignment === "right" ? "margin-left:auto;margin-right:0" : indentLeft ? `margin-left:${indentLeft}px` : "",
    borderStyle && borderWidth > 0 ? `border-collapse:collapse;border-style:${borderStyle};border-width:${borderWidth}px;border-color:${borderColor || "#33403a"}` : ""
  ].filter(Boolean);
  const output = {};
  if (effectiveWidthPx) output["data-tpi-width-px"] = effectiveWidthPx;
  if (widthPct) output["data-tpi-width-pct"] = widthPct;
  if (autoFit) output["data-tpi-autofit"] = autoFit;
  if (alignment) output["data-tpi-alignment"] = alignment;
  if (indentLeft) output["data-tpi-indent-left"] = indentLeft;
  if (stylePreset) output["data-tpi-style"] = stylePreset;
  if (borderStyle) output["data-tpi-border-style"] = borderStyle;
  if (attrs.borderWidth != null) output["data-tpi-border-width"] = borderWidth;
  if (borderColor) output["data-tpi-border-color"] = borderColor;
  if (styles.length) output.style = styles.join(";");
  return output;
}

function tableRowAttributes(node) {
  const heightPx = safeNumber(node.attrs && node.attrs.heightPx, 24, 640);
  return heightPx ? { "data-tpi-height-px": heightPx, style: `height:${heightPx}px` } : {};
}

function tableCellAttributes(node) {
  const attrs = node.attrs || {};
  const verticalAlign = safeEnum(attrs.verticalAlign, CELL_VERTICAL_ALIGNMENTS);
  const fill = safeColor(attrs.fill);
  const borderStyle = safeEnum(attrs.borderStyle, TABLE_BORDER_STYLES);
  const borderWidth = safeNumber(attrs.borderWidth, 0, 6) ?? 1;
  const borderColor = safeColor(attrs.borderColor);
  const styles = [
    verticalAlign ? `vertical-align:${verticalAlign}` : "",
    fill ? `background-color:${fill}` : "",
    borderStyle && borderWidth > 0 ? `border-style:${borderStyle};border-width:${borderWidth}px;border-color:${borderColor || "#33403a"}` : ""
  ].filter(Boolean);
  const output = {};
  if (attrs.colspan > 1) output.colspan = safeNumber(attrs.colspan, 1, 63);
  if (attrs.rowspan > 1) output.rowspan = safeNumber(attrs.rowspan, 1, 200);
  if (verticalAlign) output["data-tpi-vertical-align"] = verticalAlign;
  if (fill) output["data-tpi-fill"] = fill;
  if (borderStyle) output["data-tpi-cell-border-style"] = borderStyle;
  if (attrs.borderWidth != null) output["data-tpi-cell-border-width"] = borderWidth;
  if (borderColor) output["data-tpi-cell-border-color"] = borderColor;
  if (styles.length) output.style = styles.join(";");
  return output;
}

function htmlAttributes(attributes) {
  return Object.entries(attributes).map(([name, value]) => ` ${name}="${escapeText(value)}"`).join("");
}

function renderInline(nodes, ctx) {
  return (nodes || []).map(node => {
    if (node.type === "hardBreak") return "<br>";
    if (node.type === "novaImage") {
      const attrs = node.attrs || {};
      const src = safeImageSrc(attrs.src);
      if (!src) return "";
      const alt = String(attrs.alt || "Document image").slice(0, 400);
      const title = String(attrs.title || "").slice(0, 400);
      return `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}"${title ? ` title="${escapeAttribute(title)}"` : ""} loading="lazy">`;
    }
    if (node.type === "tpiBookmark") {
      const name = node.attrs && node.attrs.name;
      return typeof name === "string" && BOOKMARK_NAME.test(name) ? `<a id="${bookmarkDomId(name)}"></a>` : "";
    }
    if (node.type === "tpiField") {
      const text = fieldDisplayText(node.attrs && node.attrs.fieldType, node.attrs && node.attrs.format, ctx);
      return text ? escapeText(text) : "";
    }
    let html = escapeText(node.text || "");
    for (const mark of node.marks || []) {
      if (mark.type === "bold") html = `<strong>${html}</strong>`;
      else if (mark.type === "italic") html = `<em>${html}</em>`;
      else if (mark.type === "underline") html = `<u>${html}</u>`;
      else if (mark.type === "tpiTextStyle") {
        const style = textStyleCss(mark.attrs);
        if (style) html = `<span style="${style}">${html}</span>`;
      }
      else if (mark.type === "link") {
        const href = safeHref(mark.attrs && mark.attrs.href);
        if (href) {
          const target = href.startsWith("#") ? `#${bookmarkDomId(href.slice(1))}` : href;
          html = `<a href="${escapeText(target)}" rel="noopener noreferrer nofollow">${html}</a>`;
        }
      }
    }
    return html;
  }).join("");
}

function renderBlock(node, ctx) {
  const kids = () => (node.content || []).map(child => renderBlock(child, ctx)).join("");
  switch (node.type) {
    case "paragraph": return `<p${blockStyle(node)}>${renderInline(node.content, ctx)}</p>`;
    case "heading": return `<h${node.attrs.level}${blockStyle(node)}>${renderInline(node.content, ctx)}</h${node.attrs.level}>`;
    case "bulletList": return `<ul>${kids()}</ul>`;
    case "orderedList": return `<ol>${kids()}</ol>`;
    case "listItem": return `<li>${kids()}</li>`;
    case "blockquote": return `<blockquote>${kids()}</blockquote>`;
    case "horizontalRule": return "<hr>";
    case "table": return `<table${htmlAttributes(tableAttributes(node))}>${kids()}</table>`;
    case "tableRow": return `<tr${htmlAttributes(tableRowAttributes(node))}>${kids()}</tr>`;
    case "tableHeader": return `<th${htmlAttributes(tableCellAttributes(node))}>${kids()}</th>`;
    case "tableCell": return `<td${htmlAttributes(tableCellAttributes(node))}>${kids()}</td>`;
    default: return "";
  }
}

// Converts a Nova document node (TipTap JSON) into the article body fragment the
// Education Center already renders inside `.lesson-reading-copy`.
// `fieldContext` is captured once per publication: `now` (a Date) and the logical
// `title`. Without it, DATE/TIME/FILENAME fields render from the same fixed inputs
// so the browser preview and the published snapshot agree.
export function novaDocToHtml(doc, fieldContext = {}) {
  const ctx = { now: fieldContext.now instanceof Date ? fieldContext.now : new Date(0), title: String(fieldContext.title || "") };
  return (doc && doc.content ? doc.content : []).map(node => renderBlock(node, ctx)).join("");
}

// Publication-time field values. DATE and TIME use UTC so the snapshot is
// deterministic on any server; FILENAME is the logical document title only.
export function fieldDisplayText(fieldType, format, ctx) {
  if (fieldType === "DATE") return ctx.now.toISOString().slice(0, 10);
  if (fieldType === "TIME") return ctx.now.toISOString().slice(11, 16) + " UTC";
  if (fieldType === "FILENAME") return ctx.title.trim() || "Untitled";
  return "";
}

// Pinned workflow content is stored as the full Nova wrapper
// ({ format, version, doc }) while older records hold the bare document.
export function novaDocumentFromContent(content) {
  if (!content || typeof content !== "object") return null;
  if (content.doc && typeof content.doc === "object") return content.doc;
  return content;
}

// An approved round with no publishable text is refused rather than replacing a
// live publication with an empty page.
export function novaDocHasPublishableContent(doc) {
  const blocks = (doc && Array.isArray(doc.content)) ? doc.content : [];
  const hasText = node => {
    if (!node || typeof node !== "object") return false;
    if (node.type === "text" && String(node.text || "").trim()) return true;
    if (["horizontalRule", "table", "tableRow", "tableHeader", "tableCell", "novaImage"].includes(node.type)) return true;
    return (node.content || []).some(hasText);
  };
  return blocks.some(hasText);
}

// Standalone document mirroring the Contributor preview archive
// (paper-editor.js buildFullArticleDocument), built from the same body. The
// Education Center prefers body_html; article_html remains the stored fallback.
function articleDocumentHtml({ bodyHtml, title, subtitle, author, articleType, source, labels, destination }) {
  const meta = [author, articleType, destination, source, labels].filter(Boolean).join(" · ");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${escapeText(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
body{margin:0;background:#0f1419;color:#d7e2ec;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;line-height:1.65}
main{max-width:900px;margin:0 auto;padding:46px 24px 72px}
.kicker{color:#a855f7;font-size:12px;font-weight:800;letter-spacing:.16em;text-transform:uppercase}
h1{margin:12px 0 8px;color:#f4f8fb;font-size:42px;line-height:1.1}
.subtitle{margin:0;color:#c7d3de;font-size:18px}
.meta{margin:12px 0 34px;color:#8aa0b6;font-size:13px}
h3{margin:34px 0 12px;color:#f4f8fb;font-size:23px;line-height:1.25}
p{margin:0 0 16px}
a{color:#a855f7}
blockquote{margin:20px 0;padding:4px 0 4px 18px;border-left:3px solid #a855f7}
.embedded-media{margin:26px 0}.embedded-media iframe,.embedded-media video,.embedded-media img{display:block;width:100%;max-width:100%;background:#05080c;border:1px solid #243140;border-radius:6px}.embedded-media iframe,.embedded-media video{aspect-ratio:16/9;height:auto}.embedded-media img{height:auto}.embedded-media figcaption{margin-top:8px;color:#8aa0b6;font-size:13px}
</style>
</head>
<body><main>
<p class="kicker">Research Library · ${escapeText(articleType || "Article")}</p>
<h1>${escapeText(title)}</h1>
${subtitle ? `<p class="subtitle">${escapeText(subtitle)}</p>` : ""}
${meta ? `<p class="meta">${escapeText(meta)}</p>` : ""}
${bodyHtml}
</main></body></html>`;
}

// Builds both publication snapshot fields from the approved Nova document. No
// caller-supplied HTML is accepted or merged.
export function buildPublicationSnapshot({ doc, title, subtitle, author, articleType, source, labels, destination, now = new Date() }) {
  const bodyHtml = novaDocToHtml(doc, { now, title });
  return {
    bodyHtml,
    articleHtml: articleDocumentHtml({ bodyHtml, title, subtitle, author, articleType, source, labels, destination }),
    bodyBytes: new TextEncoder().encode(bodyHtml).length
  };
}
