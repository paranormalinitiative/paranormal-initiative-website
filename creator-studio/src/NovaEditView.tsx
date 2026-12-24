import { ArrowLeft, FileText, Presentation, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { StudioNovaPresentation } from "./novaPresentationRenderer";

interface Props {
  onBack: () => void;
  onPresentationAdded?: (presentation: { id: string; title: string; presentation?: StudioNovaPresentation }) => void | Promise<void>;
}

function novaOrigin() {
  if (typeof window !== "undefined" && ["127.0.0.1", "localhost"].includes(window.location.hostname)) {
    return "http://127.0.0.1:8787";
  }
  if (typeof window !== "undefined" && window.location.protocol === "https:" && [
    "paranormalinitiative.com",
    "www.paranormalinitiative.com",
    "studio.paranormalinitiative.com",
    "nova.paranormalinitiative.com",
  ].includes(window.location.hostname.toLowerCase())) {
    return "https://nova.paranormalinitiative.com";
  }
  return typeof window === "undefined" ? "/" : window.location.origin;
}

function novaEntryPath(origin: string) {
  // The canonical production Nova Worker owns the host root. The localhost
  // Worker keeps /nova/ as its application namespace for the official local
  // development runtime.
  return origin === "https://nova.paranormalinitiative.com" ? "/" : "/nova/";
}

type NovaSurface = "documents" | "slides";
const NOVA_SURFACE_KEY = "studioflow.nova-edit.surface";

function presentationFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const value = new URLSearchParams(window.location.search).get("presentation")?.trim();
  return value || null;
}

function readSurface(): NovaSurface | null {
  if (typeof window === "undefined") return null;
  const stored = window.localStorage.getItem(NOVA_SURFACE_KEY);
  return stored === "documents" || stored === "slides" ? stored : null;
}

export function NovaEditView({ onBack, onPresentationAdded }: Props) {
  const origin = novaOrigin();
  const [presentationId, setPresentationId] = useState<string | null>(presentationFromLocation);
  const [surface, setSurface] = useState<NovaSurface | null>(() => presentationFromLocation() ? "slides" : readSurface());
  const [notice, setNotice] = useState("");
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => {
    if (surface) window.localStorage.setItem(NOVA_SURFACE_KEY, surface);
    else window.localStorage.removeItem(NOVA_SURFACE_KEY);
  }, [surface]);
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      const frame = frameRef.current;
      const expectedOrigin = new URL(origin, window.location.href).origin;
      const payload = event.data as { source?: unknown; type?: unknown; presentationId?: unknown; title?: unknown; presentation?: unknown } | null;
      if (!frame || event.source !== frame.contentWindow || event.origin !== expectedOrigin || !payload || payload.source !== "tpi-nova" || (payload.type !== "nova-presentation:add-to-production" && payload.type !== "nova-presentation:updated")) return;
      if (typeof payload.presentationId !== "string" || !payload.presentationId.trim() || typeof payload.title !== "string" || !payload.title.trim()) return;
      await onPresentationAdded?.({ id: payload.presentationId.trim().slice(0, 160), title: payload.title.trim().slice(0, 120), presentation: payload.presentation as StudioNovaPresentation | undefined });
      setNotice(payload.type === "nova-presentation:updated" ? `“${payload.title.trim().slice(0, 120)}” was updated in My Scenes.` : `“${payload.title.trim().slice(0, 120)}” was added to My Scenes.`);
      window.setTimeout(() => setNotice(""), 4200);
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [onPresentationAdded, origin]);
  if (surface) {
    const label = surface === "documents" ? "Documents" : "Slides";
    const hash = surface === "slides" && presentationId ? `#/slides/${encodeURIComponent(presentationId)}` : `#/${surface}`;
    return <section className="nova-edit-hub nova-edit-embedded" aria-labelledby="nova-edit-surface-heading">
      <header className="nova-edit-hero nova-edit-surface-header">
        <button type="button" className="ghost-button nova-edit-back" onClick={() => { setPresentationId(null); setSurface(null); window.history.replaceState(null, "", "/studio/?view=nova-edit"); }}><ArrowLeft size={16} /> Back to Nova Edit</button>
        <div className="nova-edit-kicker"><Sparkles size={15} /> Creator Studio authoring</div>
        <h1 id="nova-edit-surface-heading">Nova Edit {label}</h1>
        <p>Focused authoring for production documents and presentations. Your work remains in the shared Nova workspace.</p>
      </header>
      {notice ? <div className="nova-edit-notice" role="status">{notice}</div> : null}
      <iframe ref={frameRef} className="nova-edit-frame" title={`Nova Edit ${label}`} src={`${origin}${novaEntryPath(origin)}?mode=studioflow&embedded=1${hash}`} />
    </section>;
  }
  return (
    <section className="nova-edit-hub" aria-labelledby="nova-edit-heading">
      <header className="nova-edit-hero">
        <button type="button" className="ghost-button nova-edit-back" onClick={onBack}><ArrowLeft size={16} /> Back to Creator Studio</button>
        <div className="nova-edit-kicker"><Sparkles size={15} /> Production authoring</div>
        <h1 id="nova-edit-heading">Nova Edit</h1>
        <p>Write the show, shape the presentation, and keep production material in one structured workspace.</p>
      </header>
      <div className="nova-edit-cards">
        <button type="button" className="nova-edit-card" onClick={() => setSurface("documents")}>
          <span className="nova-edit-card-icon"><FileText size={22} /></span>
          <span><strong>Nova Edit Documents</strong><small>Scripts, show notes, talking points, research and production plans.</small></span>
        </button>
        <button type="button" className="nova-edit-card" onClick={() => setSurface("slides")}>
          <span className="nova-edit-card-icon"><Presentation size={22} /></span>
          <span><strong>Nova Edit Slides</strong><small>Build a deck for a webinar, livestream, recording or class.</small></span>
        </button>
      </div>
      <div className="nova-edit-contract">
        <strong>Connected workspace</strong>
        <span>Nova owns the structured document and presentation. Add a presentation to My Scenes from inside Nova, then return here to keep it in your production plan while editing remains in Nova.</span>
      </div>
    </section>
  );
}
