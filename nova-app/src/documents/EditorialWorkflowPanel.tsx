import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, RotateCcw, Send, Trash2, Undo2 } from "lucide-react";
import { describeNovaError, novaApi } from "../lib/api";
import { formatTimestamp } from "../lib/format";
import type { NovaEditorialStatusResponse } from "../lib/types";

interface Props {
  itemId: string;
  onStateChange: (status: NovaEditorialStatusResponse | null) => void;
  onDeleted: () => void;
}

type Action = "submit" | "withdraw" | "resubmit" | "revision" | "delete";
type MetadataKey = "subtitle" | "destination" | "contributionType" | "author" | "affiliation" | "organization" | "correspondence" | "website";
type MetadataDraft = Record<MetadataKey, string>;

const statusLabels: Record<string, string> = {
  legacy: "Not enrolled",
  draft: "Draft",
  submitted: "Submitted",
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved — awaiting publication"
};

function statusLabel(value?: string) {
  return statusLabels[value || ""] || value || "Unknown";
}

export function EditorialWorkflowPanel({ itemId, onStateChange, onDeleted }: Props) {
  const [status, setStatus] = useState<NovaEditorialStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const [metadata, setMetadata] = useState<MetadataDraft | null>(null);
  const [metadataDirty, setMetadataDirty] = useState(false);
  const [metadataBusy, setMetadataBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await novaApi.getEditorialStatus(itemId);
      setStatus(response);
      onStateChange(response);
    } catch (loadError) {
      setStatus(null);
      onStateChange(null);
      setError(describeNovaError(loadError));
    } finally {
      setLoading(false);
    }
  }, [itemId, onStateChange]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const article = status?.article;
    if (!article) return;
    setMetadata({
      subtitle: article.subtitle || "",
      destination: article.destination || "",
      contributionType: article.articleType || "",
      author: article.author || "",
      affiliation: article.affiliation || "",
      organization: article.organization || "",
      correspondence: article.correspondence || "",
      website: article.website || ""
    });
    setMetadataDirty(false);
  }, [status?.article?.articleId, status?.article?.title, status?.article?.subtitle, status?.article?.destination, status?.article?.articleType, status?.article?.author, status?.article?.affiliation, status?.article?.organization, status?.article?.correspondence, status?.article?.website]);

  const run = async (action: Action) => {
    const articleId = status?.article?.articleId;
    if (!articleId || busy) return;
    setBusy(action);
    setError("");
    try {
      if (action === "submit") await novaApi.submitArticleForReview(articleId);
      if (action === "withdraw") await novaApi.withdrawArticleSubmission(articleId);
      if (action === "resubmit") await novaApi.resubmitArticle(articleId);
      if (action === "revision") await novaApi.startArticleRevision(articleId);
      if (action === "delete") {
        await novaApi.deleteArticle(articleId);
        onDeleted();
        return;
      }
      await load();
    } catch (actionError) {
      setError(describeNovaError(actionError));
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <section className="nova-editorial-panel" data-testid="editorial-workflow-panel"><p className="nova-muted">Checking editorial status…</p></section>;
  if (!status?.linked) return null;
  if (status.applicable === false) return null;

  const article = status.article;
  const workflow = status.workflow;
  if (!article || !workflow) return null;
  const workflowLocked = workflow.locked;

  const saveMetadata = async () => {
    if (!metadata || metadataBusy || workflowLocked) return;
    setMetadataBusy(true);
    setError("");
    try {
      await novaApi.updateArticleMetadata(article.articleId, metadata);
      await load();
    } catch (saveError) {
      setError(describeNovaError(saveError));
    } finally {
      setMetadataBusy(false);
    }
  };

  return (
    <section className="nova-editorial-panel" aria-label="Editorial workflow" data-testid="editorial-workflow-panel">
      <div className="nova-editorial-heading">
        <div>
          <p className="nova-kicker">Education Center</p>
          <h2>Editorial workflow</h2>
        </div>
        <span className={`nova-editorial-status nova-editorial-status-${article.editorialStatus || "draft"}`} data-testid="editorial-status">
          {statusLabel(article.editorialStatus)}
        </span>
      </div>

      <p className="nova-editorial-copy">
        {article.publicationStatus === "published"
          ? `The public article remains live${workflow.publishedAt ? ` since ${formatTimestamp(workflow.publishedAt)}` : ""}.`
          : "The document is not currently published in the Education Center."}
        {workflow.locked ? " Editing is locked while this submission is in the editorial process." : ""}
      </p>

      {workflow.reviewFeedback ? (
        <div className="nova-editorial-feedback" role="note" data-testid="editorial-feedback">
          <strong>Reviewer feedback</strong>
          <p>{workflow.reviewFeedback}</p>
          {workflow.reviewFeedbackAt ? <time>{formatTimestamp(workflow.reviewFeedbackAt)}</time> : null}
        </div>
      ) : null}

      {error ? <p className="nova-inline-error" role="alert" data-testid="editorial-error">{error}</p> : null}

      {metadata ? (
        <section className="nova-article-metadata" aria-label="Public article details" data-testid="article-metadata-panel">
          <div>
            <h3>Public article details</h3>
            <p>The document title above is also the public article title. These remaining details stay attached to the Education Center article while the body remains an editable Nova document.</p>
          </div>
          <div className="nova-metadata-grid">
            {([
              ["subtitle", "Subtitle"],
              ["destination", "Destination"],
              ["contributionType", "Contribution type"],
              ["author", "Author"],
              ["affiliation", "Affiliation"],
              ["organization", "Organization"],
              ["correspondence", "Correspondence"],
              ["website", "Website"]
            ] as [MetadataKey, string][]).map(([key, label]) => (
              <label className="nova-field" key={key}>
                <span>{label}</span>
                <input
                  type={key === "website" ? "url" : "text"}
                  value={metadata[key]}
                  disabled={workflowLocked || metadataBusy}
                  onChange={event => { setMetadata(current => current ? { ...current, [key]: event.target.value } : current); setMetadataDirty(true); }}
                />
              </label>
            ))}
          </div>
          <div className="nova-editorial-actions">
            <button type="button" className="nova-button" data-testid="save-article-metadata" disabled={!metadataDirty || workflowLocked || metadataBusy} onClick={() => void saveMetadata()}>
              {metadataBusy ? "Saving details…" : "Save article details"}
            </button>
            {workflowLocked ? <span className="nova-meta-text">Details unlock when review is withdrawn or changes are requested.</span> : null}
          </div>
        </section>
      ) : null}

      <div className="nova-editorial-actions">
        {workflow.canSubmit ? <button type="button" className="nova-button nova-button-primary" data-testid="submit-for-review" disabled={busy !== null} onClick={() => void run("submit")}><Send size={14} aria-hidden="true" />{busy === "submit" ? "Submitting…" : "Submit for review"}</button> : null}
        {workflow.canWithdraw ? <button type="button" className="nova-button" data-testid="withdraw-submission" disabled={busy !== null} onClick={() => void run("withdraw")}><Undo2 size={14} aria-hidden="true" />{busy === "withdraw" ? "Withdrawing…" : "Withdraw submission"}</button> : null}
        {workflow.canResubmit ? <button type="button" className="nova-button nova-button-primary" data-testid="resubmit-for-review" disabled={busy !== null} onClick={() => void run("resubmit")}><RotateCcw size={14} aria-hidden="true" />{busy === "resubmit" ? "Resubmitting…" : "Resubmit for review"}</button> : null}
        {workflow.canStartRevision ? <button type="button" className="nova-button nova-button-primary" data-testid="start-new-revision" disabled={busy !== null} onClick={() => void run("revision")}><RotateCcw size={14} aria-hidden="true" />{busy === "revision" ? "Opening revision…" : "Start new revision"}</button> : null}
        {workflow.canDeleteArticle ? <button type="button" className="nova-button nova-button-danger-quiet" data-testid="remove-article" disabled={busy !== null} onClick={() => { if (window.confirm("Remove this article from the Education Center? Your Nova document history will be preserved.")) void run("delete"); }}><Trash2 size={14} aria-hidden="true" />{busy === "delete" ? "Removing…" : "Remove article"}</button> : null}
      </div>

      <p className="nova-editorial-footnote">
        {article.editorialStatus === "approved" && article.publicationStatus !== "published"
          ? <><CheckCircle2 size={14} aria-hidden="true" /> Approved content is waiting for an authorized Publisher.</>
          : article.publicationStatus === "published"
            ? <><Clock3 size={14} aria-hidden="true" /> Publishing is separate from editing; a new revision keeps the current public snapshot live.</>
            : "Submit when the document is ready. Reviewers and Publishers work from the protected editorial queue."}
      </p>
    </section>
  );
}
