import type { NovaCollection, NovaItemStatus, NovaItemSummary, NovaLegacyArticle } from "../lib/types";
import { collectionPath } from "../lib/tree";
import { formatShortTimestamp, statusLabel } from "../lib/format";

interface Props {
  items: NovaItemSummary[];
  collections: NovaCollection[];
  view: "active" | "archived" | "trash";
  filterLabel: string;
  search: string;
  sort: DocumentSort;
  loading: boolean;
  legacyArticles: NovaLegacyArticle[];
  legacyImportingId: string | null;
  onOpen: (id: string) => void;
  onOpenLegacy: (article: NovaLegacyArticle) => void;
  onCreate: () => void;
  creating: boolean;
  onSearch: (value: string) => void;
  onSort: (value: DocumentSort) => void;
}

export type DocumentSort = "newest" | "oldest" | "title-asc" | "title-desc";

export function DocumentList({ items, collections, view, filterLabel, search, sort, loading, legacyArticles, legacyImportingId, onOpen, onOpenLegacy, onCreate, creating, onSearch, onSort }: Props) {
  const visibleArticles = ((view === "active" && (filterLabel === "All documents" || filterLabel === "Unfiled")) || (view === "trash" && filterLabel === "All documents"))
    ? legacyArticles.filter(article => {
      const needle = search.trim().toLowerCase();
      const statusMatches = view === "trash" ? article.status === "deleted" && !article.novaItemId : true;
      return statusMatches && (!needle || `${article.title} ${article.subtitle || ""} ${article.destination || ""} ${article.contributionType || ""} ${article.author || ""}`.toLowerCase().includes(needle));
    })
    : [];
  const entries = [
    ...items.map(item => ({ kind: "nova" as const, item, sortAt: item.updatedAt || item.createdAt })),
    ...visibleArticles.map(article => ({ kind: "article" as const, article, sortAt: article.updatedAt || article.createdAt }))
  ].sort((left, right) => {
    if (sort === "title-asc" || sort === "title-desc") {
      const leftTitle = left.kind === "nova" ? left.item.title : left.article.title;
      const rightTitle = right.kind === "nova" ? right.item.title : right.article.title;
      const compared = leftTitle.localeCompare(rightTitle, undefined, { sensitivity: "base" });
      return sort === "title-asc" ? compared : -compared;
    }
    const compared = String(left.sortAt || "").localeCompare(String(right.sortAt || ""));
    return sort === "newest" ? -compared : compared;
  });
  const totalVisibleDocuments = entries.length;
  const hasVisibleDocuments = totalVisibleDocuments > 0;
  return (
    <section className="nova-list-panel" aria-label="Documents" data-testid="document-list-panel">
      <div className="nova-list-head">
        <div>
          <p className="nova-kicker">{view === "active" ? "Documents" : view === "archived" ? "Archive" : "Trash"}</p>
          <h1 className="nova-list-title">{filterLabel}</h1>
          <p className="nova-list-count" data-testid="document-count">
            {loading ? "Loading…" : `${totalVisibleDocuments} document${totalVisibleDocuments === 1 ? "" : "s"}`}
          </p>
        </div>
        {view === "active" ? (
          <button
            type="button"
            className="nova-button nova-button-primary"
            data-testid="new-document"
            disabled={creating}
            onClick={onCreate}
          >
            {creating ? "Creating…" : "New document"}
          </button>
        ) : null}
      </div>

      <label className="nova-document-search">
        <span>Search documents</span>
        <input
          type="search"
          data-testid="document-search"
          value={search}
          maxLength={160}
          placeholder="Search title, topic, or author"
          onChange={event => onSearch(event.target.value)}
        />
        {search ? (
          <button type="button" className="nova-document-search-clear" onClick={() => onSearch("")} aria-label="Clear document search">
            Clear
          </button>
        ) : null}
      </label>

      <div className="nova-list-tools">
        <label className="nova-sort-control">
          <span>Sort</span>
          <select data-testid="document-sort" value={sort} onChange={event => onSort(event.target.value as DocumentSort)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="title-asc">Title A–Z</option>
            <option value="title-desc">Title Z–A</option>
          </select>
        </label>
      </div>

      {loading ? (
        <p className="nova-muted" role="status">Loading documents…</p>
      ) : !hasVisibleDocuments ? (
        <div className="nova-empty" data-testid="document-empty">
          <h2>{view === "active" ? "No documents here yet" : view === "archived" ? "Nothing archived" : "Trash is empty"}</h2>
          <p>
            {view === "active"
              ? search
                ? "No document titles match this search. Try a different term or clear the search."
                : "Create a document to start writing. Nova saves structured document JSON, not HTML."
              : view === "archived"
                ? "Archived documents remain available and can be restored at any time."
                : "Documents in Trash can be restored until they are permanently deleted."}
          </p>
          {view === "active" ? (
            <button type="button" className="nova-button" onClick={onCreate} disabled={creating}>Create a document</button>
          ) : null}
        </div>
      ) : (
        <>
          {entries.length > 0 ? (
            <ul className="nova-doc-rows" data-testid="documents-unified-list">
              {entries.map(entry => entry.kind === "nova" ? (
                <li key={entry.item.id}>
                  <button
                    type="button"
                    className="nova-doc-row"
                    data-testid="document-row"
                    data-document-id={entry.item.id}
                    onClick={() => onOpen(entry.item.id)}
                  >
                    <span className="nova-doc-main">
                      <span className="nova-doc-title">{entry.item.title || "Untitled Document"}</span>
                      <span className="nova-doc-folder">{collectionPath(collections, entry.item.collectionId)}</span>
                    </span>
                    <span className="nova-doc-meta">
                      {entry.item.status !== "active" ? (
                        <span className={`nova-status nova-status-${entry.item.status}`}>{statusLabel(entry.item.status)}</span>
                      ) : (
                        <span className="nova-status nova-status-active">Active</span>
                      )}
                      <span className="nova-doc-updated" data-testid="document-updated">{formatShortTimestamp(entry.item.updatedAt)}</span>
                      <span className="nova-doc-version">v{entry.item.version}</span>
                    </span>
                  </button>
                </li>
              ) : (
                <li key={entry.article.id}>
                  <button
                    type="button"
                    className="nova-doc-row nova-article-row"
                    data-testid="article-document-row"
                    data-article-id={entry.article.id}
                    disabled={legacyImportingId !== null}
                    onClick={() => onOpenLegacy(entry.article)}
                  >
                    <span className="nova-doc-main">
                      <span className="nova-doc-title">{entry.article.title || "Untitled article"}</span>
                      <span className="nova-doc-folder">
                        {entry.article.subtitle || `${entry.article.contributionType || "Article"} · ${entry.article.destination || "Education Center"}`}
                      </span>
                    </span>
                    <span className="nova-doc-meta">
                      <span className={`nova-status nova-status-${entry.article.status === "deleted" ? "trash" : "active"}`}>
                        {entry.article.status === "published" ? "Published" : entry.article.status === "deleted" ? "Removed" : "Draft"}
                      </span>
                      <span className="nova-doc-updated">{legacyImportingId === entry.article.id ? "Opening…" : view === "trash" ? "Restore to edit" : "Open in Nova"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}

export function viewForStatus(status: NovaItemStatus): "active" | "archived" | "trash" {
  return status === "trash" ? "trash" : status === "archived" ? "archived" : "active";
}
