import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const repoRoot = new URL("../../", import.meta.url);
const api = readFileSync(new URL("functions/api/[[path]].js", repoRoot), "utf8");
const nova = readFileSync(new URL("lib/nova.js", repoRoot), "utf8");
const editor = readFileSync(new URL("paper-editor.js", repoRoot), "utf8");
const editorHtml = readFileSync(new URL("paper-editor.html", repoRoot), "utf8");
const client = readFileSync(new URL("api-client.js", repoRoot), "utf8");

const checks = [
  ["workspace routes accept only contributors or effective editorial managers", api.includes("requireEditorialWorkspaceAccess(request, env, user => handleCreateArticle") && api.includes("EDITORIAL_CONTENT_MANAGER_ROLES")],
  ["author ownership remains enforced", api.includes("existingArticle.created_by !== user.id && !editorialManager") && api.includes("You can only delete your own articles")],
  ["unpublished article deletion is a recoverable soft removal", api.includes("UPDATE articles SET status = 'deleted'") && api.includes("editorialHistoryPreserved: true") && api.includes("article.author_removed")],
  ["published document removal preserves the Education Center snapshot", api.includes("status = 'archived'") && api.includes("publicEducationCenterPreserved: true") && api.includes("article.document_removed")],
  ["manager edits preserve the article owner", api.includes("WHERE articles.created_by = excluded.created_by OR ? = 1") && api.includes("ownerId: existingArticle.created_by")],
  ["linked Nova documents stay owned by their author during manager edits", api.includes("itemOwnerId = article.created_by") && nova.includes("const ownerId = options.ownerId || user.id") && nova.includes("WHERE id = ? AND owner_id = ? AND version = ?")],
  ["manager Nova edits are audited", api.includes("article.nova_document_updated_by_manager") && api.includes("updateNovaItemForOwner(env, user, resolved.article.nova_item_id, data || {}, { ownerId: resolved.itemOwnerId })")],
  ["workspace managers can load all content through the protected admin list", editor.includes("window.TPIApi.adminArticles({ status: \"all\", includeContent: true, pageSize: 100 })") && client.includes("adminArticles:") && api.includes("includeContent = url.searchParams.get(\"includeContent\") === \"1\"")],
  ["contributors can publish their own normal documents without a review gate", api.includes("Contributor access includes the ability to publish") && api.includes("const storedStatus = status") && api.includes('const editorialStatus = existingArticle?.editorial_status || "legacy"') && !api.includes("New documents must be saved as drafts and submitted through Nova Editorial Workspace before publication.")],
  ["member-facing compatibility wording is current", !editor.includes("Legacy editor") && !editor.includes("Legacy Conversion Queue") && !editor.includes("Legacy Site Page") && !editor.includes("No legacy pages") && !editor.includes("Convert All Legacy") && !editorHtml.includes("Legacy editor toolbar") && !api.includes("legacy account role") && !api.includes("legacy sources are protected")],
  ["deleted content is separated from editable drafts", editor.includes('const removed = articles.filter(article => article.status === "deleted")') && editor.includes('renderContentLibrarySection("Removed", removed)')],
  ["paper editor exposes a visible safe current-document delete action", editorHtml.includes('class="nova-document-action nova-document-action-danger" data-action="content-delete-current"') && editor.includes('Move this document to Trash?') && editor.includes('if (action === "content-delete-current") deleteContentArticle(currentArticleId)')],
  ["published content is separated into its own Nova list", editor.includes('all: a => a.status !== "deleted" && a.status !== "published"') && editor.includes('published: a => a.status !== "deleted" && a.publicationState === "published"') && editorHtml.includes('data-nova-filter="published"')],
  ["Documents is the single workspace collection navigation", !editorHtml.includes('data-nova-filter="mine"') && !editor.includes('mine: a =>') && editorHtml.includes('data-nova-filter="all"')],
  ["compatibility migration cannot flash before Nova opens", editorHtml.includes('editor-booting') && editor.includes('function finishEditorBoot()') && editor.includes('document.body.classList.remove("editor-booting")')],
  ["document opens keep the workspace hidden until the latest Nova request finishes", editor.includes('let editorOpenRequest = 0') && editor.includes('document.body.classList.add("editor-booting")') && editor.includes('const requestId = ++editorOpenRequest') && editor.includes('if (requestId !== editorOpenRequest) return;')],
  ["normal documents do not load the compatibility editor before Nova migration", editor.includes('if (!canMigrate) {') && editor.includes('loadArticleIntoEditor(article);') && editor.includes('await convertLegacyArticleToNova(article.id, isCurrent, article)') && editor.indexOf('loadArticleIntoEditor(article);') > editor.indexOf('if (!canMigrate) {')],
  ["Nova bundle is warmed before a document row is opened", editor.includes('void loadNovaScripts().catch(() => {})') && editor.includes('mount the already-loaded editor')],
  ["document rows pass their loaded record into the single open path", editor.includes('editContentArticle(article.id, article)') && editor.includes('selectedArticle || novaHomeArticles.find(item => item.id === articleId)') && editor.includes('openLinkedNovaArticle(article.id, isCurrent, article)')],
  ["workflow refresh cannot delay the visible Nova editor", editor.includes('setStatus("Nova document loaded")') && editor.includes('void refreshWorkflowState(articleId).catch(() => {})')],
  ["workspace removal uses the document-scoped route while admin moderation stays separate", editor.includes("window.TPIApi.deleteArticle(articleId)") && client.includes("deleteAdminArticle:") && api.includes('path.match(/^\\/admin\\/articles\\/[^/]+$/)')],
  ["login exposes the server-resolved staff appointment to the editor", api.includes("try { staffIdentity = await publicStaffIdentity(env, user); } catch (error) {}") && api.includes("staffIdentity,") && editor.includes("staffIdentity: result.user.staffIdentity")],
];

for (const [label, passed] of checks) console.log(`${passed ? "PASS" : "FAIL"} ${label}`);
assert.equal(checks.filter(([, passed]) => !passed).length, 0, "Nova editorial content-control contract failed");
console.log(`TPI-NOVA editorial content controls: ${checks.length}/${checks.length} passed`);
