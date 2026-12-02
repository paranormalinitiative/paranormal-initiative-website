import { useCallback, useEffect, useState } from "react";
import { FolderPlus, Layers } from "lucide-react";
import { NovaApiError, describeNovaError, novaApi } from "../lib/api";
import { convertLegacyHtmlToNova } from "../lib/legacyConversion";
import type { NovaCollection, NovaItemSummary, NovaLegacyArticle } from "../lib/types";
import { AccessNotice } from "./AccessNotice";
import { CollectionTree } from "./CollectionTree";
import { DocumentEditor } from "./DocumentEditor";
import { DocumentList, type DocumentSort } from "./DocumentList";
import { Modal } from "../shared-editor/Modal";

interface Props {
  documentId: string | null;
  onNavigateDocument: (id: string | null) => void;
  editorialMode?: boolean;
}

type View = "active" | "archived" | "trash";
type FolderDialog = { mode: "create" } | { mode: "rename"; collection: NovaCollection };
const SORT_STORAGE_KEY = "tpi-nova-document-sort";

const BLANK_CONTENT = {
  format: "nova-document" as const,
  version: 1 as const,
  doc: { type: "doc", content: [{ type: "paragraph" }] }
};

export default function DocumentsSurface({ documentId, onNavigateDocument, editorialMode = true }: Props) {
  const [view, setView] = useState<View>("active");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<DocumentSort>(() => {
    try {
      const stored = window.localStorage.getItem(SORT_STORAGE_KEY);
      return stored === "oldest" || stored === "title-asc" || stored === "title-desc" ? stored : "newest";
    } catch {
      return "newest";
    }
  });
  const [collections, setCollections] = useState<NovaCollection[]>([]);
  const [items, setItems] = useState<NovaItemSummary[]>([]);
  const [allItems, setAllItems] = useState<NovaItemSummary[]>([]);
  const [legacyArticles, setLegacyArticles] = useState<NovaLegacyArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ status: number | null; message: string } | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [creating, setCreating] = useState(false);
  const [folderDialog, setFolderDialog] = useState<FolderDialog | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderError, setFolderError] = useState("");
  const [folderBusy, setFolderBusy] = useState(false);
  const [legacyImportingId, setLegacyImportingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [collectionsResponse, itemsResponse, allItemsResponse, articlesResponse] = await Promise.all([
        novaApi.listCollections(),
        novaApi.listItems({
          status: view,
          collectionId: filter === "all" ? undefined : filter,
          search: search.trim() || undefined
        }),
        novaApi.listItems({ status: "all", limit: 200 }),
        editorialMode ? novaApi.listOwnedArticles() : Promise.resolve({ articles: [] as NovaLegacyArticle[] })
      ]);
      setCollections(collectionsResponse.collections);
      setItems(itemsResponse.items);
      setAllItems(allItemsResponse.items);
      setLegacyArticles(articlesResponse.articles.filter(article => !article.novaItemId && article.contributionType !== "TPI Video"));
      setError(null);
    } catch (loadError) {
      const status = loadError instanceof NovaApiError ? loadError.status : null;
      setError({ status, message: describeNovaError(loadError) });
      setItems([]);
      setAllItems([]);
      setLegacyArticles([]);
    } finally {
      setLoading(false);
    }
  }, [editorialMode, view, filter, search]);

  useEffect(() => { void load(); }, [load, refreshToken]);
  useEffect(() => {
    try { window.localStorage.setItem(SORT_STORAGE_KEY, sort); } catch { /* preference storage is optional */ }
  }, [sort]);

  const refresh = () => setRefreshToken(token => token + 1);

  const selectFolder = (nextFilter: string) => {
    setFilter(nextFilter);
    setView("active");
    if (documentId) onNavigateDocument(null);
  };

  const selectView = (nextView: View) => {
    setView(nextView);
    if (documentId) onNavigateDocument(null);
  };

  const createDocument = async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const collectionId = filter !== "all" && filter !== "unfiled" ? filter : null;
      const response = await novaApi.createItem({
        title: "Untitled Document",
        content: BLANK_CONTENT,
        collectionId
      });
      refresh();
      onNavigateDocument(response.item.id);
    } catch (createError) {
      const status = createError instanceof NovaApiError ? createError.status : null;
      setError({ status, message: describeNovaError(createError) });
    } finally {
      setCreating(false);
    }
  };

  const openLegacyArticle = async (article: NovaLegacyArticle) => {
    if (legacyImportingId) return;
    setLegacyImportingId(article.id);
    setError(null);
    try {
      const sourceHtml = article.bodyHtml?.trim() ? article.bodyHtml : article.articleHtml || "";
      const converted = await convertLegacyHtmlToNova(sourceHtml);
      const response = await novaApi.linkArticleToNova(article.id, {
        format: "nova-document",
        version: 1,
        doc: converted.doc
      });
      refresh();
      onNavigateDocument(response.novaItemId);
    } catch (importError) {
      const status = importError instanceof NovaApiError ? importError.status : null;
      setError({ status, message: describeNovaError(importError) });
    } finally {
      setLegacyImportingId(null);
    }
  };

  const openFolderDialog = (dialog: FolderDialog, initialName = "") => {
    setFolderDialog(dialog);
    setFolderName(initialName);
    setFolderError("");
  };

  const submitFolder = async () => {
    if (!folderDialog || folderBusy) return;
    const name = folderName.trim();
    if (!name) {
      setFolderError("Enter a folder name.");
      return;
    }
    setFolderBusy(true);
    setFolderError("");
    try {
      if (folderDialog.mode === "rename") {
        await novaApi.renameCollection(folderDialog.collection.id, name);
      } else {
        const parentId = filter !== "all" && filter !== "unfiled" ? filter : null;
        await novaApi.createCollection({ name, parentId });
      }
      setFolderDialog(null);
      setFolderName("");
      refresh();
    } catch (folderFailure) {
      setFolderError(describeNovaError(folderFailure));
    } finally {
      setFolderBusy(false);
    }
  };

  const filterLabel = filter === "all"
    ? "All documents"
    : filter === "unfiled"
      ? "Unfiled"
      : collections.find(collection => collection.id === filter)?.name ?? "Folder";

  const sidebarCounts = {
    documents: allItems.filter(item => item.status === "active").length + legacyArticles.length,
    archive: allItems.filter(item => item.status === "archived").length,
    trash: allItems.filter(item => item.status === "trash").length + legacyArticles.filter(article => article.status === "deleted" && !article.novaItemId).length,
    drafts: legacyArticles.filter(article => article.status !== "published" && article.status !== "deleted").length,
    published: legacyArticles.filter(article => article.status === "published").length,
    removed: legacyArticles.filter(article => article.status === "deleted").length
  };

  const authFailure = error && (error.status === 401 || error.status === 403);
  if (authFailure) {
    return <AccessNotice status={error.status} message={error.message} onRetry={() => void load()} />;
  }

  return (
    <div className="nova-surface">
      <aside className="nova-sidebar" aria-label="Nova navigation" data-testid="nova-sidebar">
        <div className="nova-sidebar-views" role="tablist" aria-label="Document views">
          {(["active", "archived", "trash"] as View[]).map(candidate => (
            <button
              key={candidate}
              type="button"
              role="tab"
              aria-selected={view === candidate}
              className={`nova-view-tab${view === candidate ? " is-active" : ""}`}
              data-testid={`view-${candidate}`}
              onClick={() => selectView(candidate)}
            >
              <span>{candidate === "active" ? "Documents" : candidate === "archived" ? "Archive" : "Trash"}</span>
              <span className="nova-view-count">{candidate === "active" ? sidebarCounts.documents : candidate === "archived" ? sidebarCounts.archive : sidebarCounts.trash}</span>
            </button>
          ))}
        </div>

        <div className="nova-sidebar-section">
          <div className="nova-sidebar-heading">
            <span>Folders</span>
            <button
              type="button"
              className="nova-sidebar-action"
              data-testid="new-folder"
              onClick={() => openFolderDialog({ mode: "create" })}
            >
              <FolderPlus size={14} strokeWidth={1.9} aria-hidden="true" focusable="false" />
              <span>New</span>
            </button>
          </div>
          <button
            type="button"
            className={`nova-folder-row nova-folder-all${filter === "all" ? " is-selected" : ""}`}
            data-testid="folder-all"
            onClick={() => selectFolder("all")}
          >
            <Layers className="nova-folder-glyph" size={15} strokeWidth={1.9} aria-hidden="true" focusable="false" />
            <span className="nova-folder-name">All documents</span>
          </button>
          <CollectionTree
            collections={collections}
            selected={filter}
            onSelect={selectFolder}
            onRename={collection => openFolderDialog({ mode: "rename", collection }, collection.name)}
          />
        </div>

        {editorialMode ? (
          <div className="nova-sidebar-section nova-sidebar-editorial" aria-label="Education Center article counts">
            <div className="nova-sidebar-heading"><span>Education Center</span></div>
            <div className="nova-sidebar-count-row"><span>Drafts</span><span>{sidebarCounts.drafts}</span></div>
            <div className="nova-sidebar-count-row"><span>Published</span><span>{sidebarCounts.published}</span></div>
            <div className="nova-sidebar-count-row"><span>Removed</span><span>{sidebarCounts.removed}</span></div>
          </div>
        ) : null}

        <p className="nova-sidebar-footnote">
          Nova stores structured document JSON. Access is currently limited to the owner, administrators and Creator
          Studio accounts while Nova entitlements are finalized.
        </p>
      </aside>

      <main className="nova-main">
        {error ? (
          <div className="nova-banner nova-banner-error" role="alert" data-testid="surface-error">
            <div>
              <strong>Nova could not refresh</strong>
              <p>{error.message}</p>
            </div>
            <div className="nova-banner-actions">
              <button type="button" className="nova-button" onClick={refresh}>Try again</button>
            </div>
          </div>
        ) : null}

        {documentId ? (
          <DocumentEditor
            itemId={documentId}
            collections={collections}
            editorialMode={editorialMode}
            onBack={() => { refresh(); onNavigateDocument(null); }}
            onChanged={refresh}
          />
        ) : (
          <DocumentList
            items={items}
            collections={collections}
            view={view}
            filterLabel={filterLabel}
            search={search}
            sort={sort}
            loading={loading}
            creating={creating}
            legacyArticles={legacyArticles}
            legacyImportingId={legacyImportingId}
            onOpen={id => onNavigateDocument(id)}
            onOpenLegacy={article => void openLegacyArticle(article)}
            onCreate={() => void createDocument()}
            onSearch={setSearch}
            onSort={setSort}
          />
        )}
      </main>

      <Modal
        open={folderDialog !== null}
        title={folderDialog?.mode === "rename" ? "Rename folder" : "New folder"}
        description={folderDialog?.mode === "rename" ? "Renaming a folder never changes the documents inside it." : "Folders organize documents. Documents return to Unfiled if a folder is deleted."}
        onClose={() => setFolderDialog(null)}
        testId="folder-dialog"
        footer={
          <>
            <span className="nova-spacer" />
            <button type="button" className="nova-button" onClick={() => setFolderDialog(null)}>Cancel</button>
            <button type="button" className="nova-button nova-button-primary" data-testid="folder-submit" disabled={folderBusy} onClick={() => void submitFolder()}>
              {folderBusy ? "Saving…" : folderDialog?.mode === "rename" ? "Rename folder" : "Create folder"}
            </button>
          </>
        }
      >
        <label className="nova-field">
          <span>Folder name</span>
          <input
            type="text"
            data-testid="folder-name-input"
            value={folderName}
            maxLength={120}
            autoComplete="off"
            onChange={event => { setFolderName(event.target.value); setFolderError(""); }}
            onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void submitFolder(); } }}
          />
        </label>
        {folderError ? <p className="nova-field-error" role="alert">{folderError}</p> : null}
      </Modal>
    </div>
  );
}
