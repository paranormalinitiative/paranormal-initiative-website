import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const read = file => readFileSync(resolve(root, file), "utf8");
const surface = read("nova-app/src/documents/EditorialWorkflowPanel.tsx");
const editor = read("nova-app/src/documents/DocumentEditor.tsx");
const api = read("nova-app/src/lib/api.ts");
const types = read("nova-app/src/lib/types.ts");
const worker = read("functions/api/[[path]].js");
const styles = read("nova-app/src/styles.css");
const documentsSurface = read("nova-app/src/documents/DocumentsSurface.tsx");
const documentList = read("nova-app/src/documents/DocumentList.tsx");
const boundaries = read("lib/application-boundaries.js");
const legacyConverter = read("nova-app/src/lib/legacyConversion.ts");
const ghostologyImport = read("scripts/sql/tpi-todd-ghostology-nova-import.sql");

const checks = [
  ["standalone Nova reads linked article workflow status", api.includes("getEditorialStatus") && surface.includes("getEditorialStatus") && worker.includes("handleNovaEditorialStatus")],
  ["workflow status is contributor-safe and owner-scoped", worker.includes("a.created_by = ?") && worker.includes("reviewFeedback") && !worker.includes("reviewer_id: article")],
  ["Nova exposes Submit for Review", surface.includes("submit-for-review") && api.includes("submitArticleForReview") && api.includes("/submission")],
  ["Nova exposes guarded withdrawal", surface.includes("withdraw-submission") && api.includes("withdrawArticleSubmission") && api.includes("submission/withdraw")],
  ["Nova exposes resubmission after requested changes", surface.includes("resubmit-for-review") && api.includes("resubmitArticle") && api.includes("submission/resubmit")],
  ["Nova exposes published revision start", surface.includes("start-new-revision") && api.includes("startArticleRevision") && api.includes("revision/start")],
  ["workflow lock disables the editor", editor.includes("editorialStatus?.workflow?.locked") && editor.includes("setEditorialStatus") && editor.includes("editorialMode")],
  ["StudioFlow Nova Edit does not receive editorial workflow controls", read("nova-app/src/shell/App.tsx").includes("editorialMode={!studioflowMode}")],
  ["workflow payload has server-derived action flags", types.includes("NovaEditorialWorkflow") && worker.includes("canSubmit") && worker.includes("canStartRevision")],
  ["workflow panel has accessible status and feedback surfaces", surface.includes('aria-label="Editorial workflow"') && surface.includes('data-testid="editorial-status"') && surface.includes('data-testid="editorial-feedback"')],
  ["workflow panel keeps the approved green Nova visual language", styles.includes(".nova-editorial-panel") && styles.includes(".nova-editorial-status-approved")],
  ["standalone Nova lists unlinked articles in the unified Documents library without changing the source article", documentsSurface.includes("listOwnedArticles") && documentsSurface.includes("linkArticleToNova") && documentList.includes("documents-unified-list") && documentList.includes("article-document-row")],
  ["legacy article conversion reuses the approved browser converter", legacyConverter.includes("/content-editor-nova-convert.js") && legacyConverter.includes("htmlToNovaDoc")],
  ["legacy article rows open as editable Nova documents", documentList.includes("onOpenLegacy") && documentList.includes("Open in Nova")],
  ["existing articles count as documents instead of disappearing below an empty state", documentList.includes("totalVisibleDocuments") && documentList.includes("!hasVisibleDocuments")],
  ["existing article rows remain clearly editable without a separate legacy section", documentList.includes("Open in Nova") && documentList.includes("entry.article.subtitle") && !documentList.includes("Your papers and articles") && !documentList.includes("legacy-content-section")],
  ["owned articles can be removed from the Education Center at any age", api.includes("deleteArticle(articleId: string)") && worker.includes("path.match(/^\\/articles\\/[^/]+\\/publication$/)") && worker.includes("article.author_removed") && worker.includes("publication-age- or")],
  ["Nova exposes an explicit article removal action", surface.includes("remove-article") && surface.includes("onDeleted") && types.includes("canDeleteArticle")],
  ["Todd Ghostology pages are included in the owner import", ghostologyImport.match(/ON CONFLICT\(id\) DO NOTHING;/g)?.length === 22 && ghostologyImport.includes("legacy-ghostology-101") && ghostologyImport.includes("legacy-ghostology-101-lesson-20") && ghostologyImport.includes("Todd_Wayne")]
  , ["canonical Nova host opens the Documents workspace", boundaries.includes('boundary === "nova"') && boundaries.includes('return "/nova/index.html"') && !boundaries.includes('return "/paper-editor.html"')]
  , ["Documents sidebar counts native and article records", documentsSurface.includes('listItems({ status: "all", limit: 200 })') && documentsSurface.includes("nova-view-count") && documentsSurface.includes("Education Center article counts")]
  , ["removed owner articles remain visible for Nova editing", documentsSurface.includes("setLegacyArticles(articlesResponse.articles.filter(article => !article.novaItemId && article.contributionType !== \"TPI Video\"))") && documentList.includes("Removed")]
  , ["legacy article rows retain editorial metadata", documentList.includes("entry.article.subtitle") && documentList.includes("entry.article.destination")]
  , ["Documents supports persistent title/date sorting", documentsSurface.includes("tpi-nova-document-sort") && documentList.includes("document-sort") && documentList.includes("title-asc") && documentList.includes("oldest")]
  , ["legacy search covers article context and authors", documentList.includes("article.destination") && documentList.includes("article.contributionType") && documentList.includes("article.author") && documentList.includes("Search title, topic, or author")]
  , ["removed unlinked articles remain reachable from Trash", documentList.includes('view === \"trash\"') && documentList.includes('article.status === \"deleted\" && !article.novaItemId') && documentsSurface.includes('article.status === "deleted" && !article.novaItemId')]
  , ["Nova exposes editable public article details", surface.includes("article-metadata-panel") && surface.includes("save-article-metadata") && api.includes("updateArticleMetadata") && types.includes("affiliation: string")]
  , ["metadata updates preserve owner access for removed articles", worker.includes("Removed articles remain recoverable owner content") && worker.includes("/metadata") && worker.includes("ARTICLE_METADATA_FIELDS")]
  , ["Nova title edits stay synchronized with the linked article", read("lib/nova.js").includes("UPDATE articles SET title = ?") && read("lib/nova.js").includes("WHERE nova_item_id = ? AND created_by = ?")]
];

let failed = 0;
for (const [label, pass] of checks) {
  try { assert.equal(pass, true); console.log(`  ok   ${label}`); }
  catch { failed += 1; console.log(`  fail ${label}`); }
}
console.log(`TPI-NOVA-009 editorial workspace verifier: ${checks.length - failed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
