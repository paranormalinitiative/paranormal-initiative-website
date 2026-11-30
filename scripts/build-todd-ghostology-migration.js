const fs = require("fs");
const path = require("path");

const repoRoot = path.resolve(__dirname, "..");
const outputPath = path.join(repoRoot, "scripts", "sql", "tpi-todd-ghostology-nova-import.sql");

// These are the Ghostology 101 pages that already exist in the canonical TPI
// website source. They were static website content, so they had no articles row
// and therefore could not appear in Nova. They are imported under Todd Wayne's
// owner account only; the original files remain in place as preserved sources.
const sources = [
  "ghostology-101.html",
  ...Array.from({ length: 20 }, (_, index) => `ghostology-101-lesson-${String(index + 1).padStart(2, "0")}.html`),
  "investigation-development-ghostology-101-academy-introduction.html"
];

function sql(value) {
  return String(value || "").replace(/'/g, "''");
}

function slugFromHref(href) {
  return href.replace(/\.html$/i, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
}

function meta(html, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<meta\\s+name=["']${escaped}["']\\s+content=["']([^"']*)["']`, "i");
  return html.match(pattern)?.[1]?.trim() || "";
}

function stripOuterBody(html) {
  return html
    .replace(/<!doctype[^>]*>/gi, "")
    .replace(/<html[\s\S]*?<body[^>]*>/i, "")
    .replace(/<\/body>[\s\S]*?<\/html>/i, "")
    .replace(/<div\s+id=["']site-header["']><\/div>/gi, "")
    .replace(/<div\s+id=["']site-footer["']><\/div>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<link[\s\S]*?>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trim();
}

function extractBody(html) {
  const readable = html.match(/<section\s+class=["'][^"']*lesson-reading-section[^"']*["'][\s\S]*?<\/section>/gi);
  const authorNote = html.match(/<section\s+class=["'][^"']*paper-author-note[^"']*["'][\s\S]*?<\/section>/i)?.[0] || "";
  if (readable?.length) return `${readable.join("\n\n")}${authorNote ? `\n\n${authorNote}` : ""}`;
  return stripOuterBody(html);
}

const rows = sources.map(source => {
  const html = fs.readFileSync(path.join(repoRoot, source), "utf8");
  const id = `legacy-${slugFromHref(source)}`;
  const isOverview = source === "ghostology-101.html";
  return {
    id,
    source,
    title: meta(html, "pp:title") || source.replace(/\.html$/i, ""),
    subtitle: meta(html, "pp:subtitle") || "Ghostology 101 Education Series",
    articleType: isOverview ? "Course Overview" : "Course Lesson",
    bodyHtml: extractBody(html)
  };
});

const statements = [
  "-- Imports Todd Wayne's existing static Ghostology 101 pages into the owner-scoped Nova article library.",
  "-- This is an additive data import, not a schema migration; run it once through the guarded production procedure.",
  "-- Additive and intentionally non-destructive: original HTML files remain published sources.",
  "-- Stable ids plus ON CONFLICT DO NOTHING preserve any later Nova edits if this file is replayed.",
  "-- Ownership is resolved only through the Todd_Wayne contributor username.",
  ""
];

for (const row of rows) {
  statements.push(
    "INSERT INTO articles (id, destination, href, title, subtitle, article_type, author, source, body_html, article_html, labels, status, created_by, updated_at)",
    `SELECT '${sql(row.id)}', 'education-area-investigation-science.html', 'published-article.html?id=${encodeURIComponent(row.id)}', '${sql(row.title)}', '${sql(row.subtitle)}', '${sql(row.articleType)}', 'Todd Wayne', '${sql(row.source)}', '${sql(row.bodyHtml)}', '', 'Imported, Ghostology 101, Legacy Site Page', 'published', c.id, CURRENT_TIMESTAMP`,
    "FROM contributors c",
    "WHERE c.username = 'Todd_Wayne'",
    "ON CONFLICT(id) DO NOTHING;",
    ""
  );
}

statements.push(
  "SELECT COUNT(*) AS imported_todd_ghostology_articles",
  "FROM articles",
  "WHERE created_by = (SELECT id FROM contributors WHERE username = 'Todd_Wayne')",
  "  AND labels LIKE '%Ghostology 101%';",
  ""
);

fs.writeFileSync(outputPath, statements.join("\n"));
console.log(`Wrote ${rows.length} Todd Ghostology article imports to ${path.relative(repoRoot, outputPath)}`);
