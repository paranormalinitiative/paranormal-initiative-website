import type { NovaCollection, NovaItemStatus, NovaItemSummary, NovaLegacyArticle } from "../lib/types";
import { collectionPath } from "../lib/tree";
import { formatShortTimestamp, statusLabel } from "../lib/format";

interface Props {
  items: NovaItemSummary[];
  collections: NovaCollection[];
  view: "active" | "archived" | "trash";
  filterLabel: string;
  search: string;
  loading: boolean;
  legacyArticles: NovaLegacyArticle[];
  legacyImportingId: string | null;
  onOpen: (id: string) => void;
  onOpenLegacy: (article: NovaLegacyArticle) => void;
  onCreate: () => void;
  creating: boolean;
  onSearch: (value: string) => void;
}

export function DocumentList({ items, collections, view, filterLabel, search, loading, legacyArticles, legacyImportingId, onOpen, onOpenLegacy, onCreate, creating, onSearch }: Props) {
  const visibleLegacyArticles = legacyArticles.filter(article => {
    const needle = search.trim().toLowerCase();
    return !needle || `${article.title} ${article.subtitle || ""}`.toLowerCase().includes(needle);
  });
  const totalVisibleDocuments = items.length + visibleLegacyArticles.length;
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
          placeholder="Search by title"
          onChange={event => onSearch(event.target.value)}
        />
        {search ? (
          <button type="button" className="nova-document-search-clear" onClick={() => onSearch("")} aria-label="Clear document search">
            Clear
          </button>
        ) : null}
      </label>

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
          {items.length > 0 ? (
            <ul className="nova-doc-rows">
              {items.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="nova-doc-row"
                    data-testid="document-row"
                    data-document-id={item.id}
                    onClick={() => onOpen(item.id)}
                  >
                    <span className="nova-doc-main">
                      <span className="nova-doc-title">{item.title || "Untitled Document"}</span>
                      <span className="nova-doc-folder">{collectionPath(collections, item.collectionId)}</span>
                    </span>
                    <span className="nova-doc-meta">
                      {item.status !== "active" ? (
                        <span className={`nova-status nova-status-${item.status}`}>{statusLabel(item.status)}</span>
                      ) : (
                        <span className="nova-status nova-status-active">Active</span>
                      )}
                      <span className="nova-doc-updated" data-testid="document-updated">{formatShortTimestamp(item.updatedAt)}</span>
                      <span className="nova-doc-version">v{item.version}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}

      {view === "active" && visibleLegacyArticles.length > 0 ? (
        <section className="nova-legacy-section" aria-labelledby="legacy-content-title" data-testid="legacy-content-section">
          <div className="nova-legacy-heading">
            <div>
              <p className="nova-kicker">Existing content</p>
              <h2 id="legacy-content-title">Your papers and articles</h2>
              <p>Your previously published content is editable here. Open an item to create its Nova working document; the public version remains unchanged until you publish an edit.</p>
            </div>
            <span className="nova-list-count">{visibleLegacyArticles.length} available</span>
          </div>
          <ul className="nova-doc-rows">
            {visibleLegacyArticles.map(article => (
              <li key={article.id}>
                <button
                  type="button"
                  className="nova-doc-row nova-legacy-row"
                  data-testid="legacy-article-row"
                  data-article-id={article.id}
                  disabled={legacyImportingId !== null}
                  onClick={() => onOpenLegacy(article)}
                >
                  <span className="nova-doc-main">
                    <span className="nova-doc-title">{article.title || "Untitled article"}</span>
                    <span className="nova-doc-folder">Article · {article.contributionType || "Article"}</span>
                  </span>
                  <span className="nova-doc-meta">
                    <span className="nova-status nova-status-active">{article.status === "published" ? "Published" : "Draft"}</span>
                    <span className="nova-doc-updated">{legacyImportingId === article.id ? "Preparing…" : "Open in Nova"}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}

export function viewForStatus(status: NovaItemStatus): "active" | "archived" | "trash" {
  return status === "trash" ? "trash" : status === "archived" ? "archived" : "active";
}
