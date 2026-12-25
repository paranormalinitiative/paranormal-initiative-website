import { Grid2X2, Image, Move, Plus, RotateCcw, Save, Trash2, Video, X } from "lucide-react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";

export type LayoutSlotKind = "camera" | "guest-grid" | "media";

export type StudioLayoutSlot = {
  id: string;
  kind: LayoutSlotKind;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
};

export type StudioCustomLayout = {
  id: string;
  name: string;
  slots: StudioLayoutSlot[];
};

export const DEFAULT_CUSTOM_LAYOUT_ID = "custom-layout";

export function createDefaultCustomLayout(name = "Custom layout"): StudioCustomLayout {
  return {
    id: DEFAULT_CUSTOM_LAYOUT_ID,
    name,
    slots: [
      { id: "camera", kind: "camera", label: "Camera", x: 5, y: 5, width: 90, height: 90, zIndex: 2 },
      { id: "guest-grid", kind: "guest-grid", label: "Guest grid", x: 68, y: 68, width: 27, height: 25, zIndex: 3 },
      { id: "media", kind: "media", label: "Media / screen", x: 5, y: 5, width: 90, height: 90, zIndex: 1 }
    ]
  };
}

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type DragState = {
  slotId: string;
  mode: "move" | "resize";
  handle?: Handle;
  startX: number;
  startY: number;
  original: StudioLayoutSlot;
};

type LayoutEditorProps = {
  layout: StudioCustomLayout;
  onChange: (layout: StudioCustomLayout) => void;
  onSave: () => void;
  onSaveAsNew: () => void;
  onCancel: () => void;
  onReset: () => void;
  saving?: boolean;
  saveError?: string;
};

const MIN_SIZE = 8;
const SNAP_DISTANCE = 1.5;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function snap(value: number, candidates: number[]) {
  const nearby = candidates.find((candidate) => Math.abs(candidate - value) <= SNAP_DISTANCE);
  return nearby ?? value;
}

function slotStyle(slot: StudioLayoutSlot, selected: boolean): CSSProperties {
  return {
    left: `${slot.x}%`,
    top: `${slot.y}%`,
    width: `${slot.width}%`,
    height: `${slot.height}%`,
    zIndex: slot.zIndex,
    ...(selected ? { cursor: "move" } : {})
  };
}

export function LayoutEditor({ layout, onChange, onSave, onSaveAsNew, onCancel, onReset, saving = false, saveError = "" }: LayoutEditorProps) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [selectedId, setSelectedId] = useState(layout.slots[0]?.id ?? "camera");
  const [guides, setGuides] = useState<{ x?: number; y?: number }>({});
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const selected = useMemo(() => layout.slots.find((slot) => slot.id === selectedId) ?? layout.slots[0], [layout.slots, selectedId]);

  useEffect(() => {
    if (!layout.slots.some((slot) => slot.id === selectedId)) setSelectedId(layout.slots[0]?.id ?? "camera");
  }, [layout.slots, selectedId]);

  useEffect(() => {
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      if (!saving) onCancel();
    };
    window.addEventListener("keydown", handleEscape, true);
    return () => window.removeEventListener("keydown", handleEscape, true);
  }, [onCancel, saving]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const canvas = canvasRef.current;
      if (!drag || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dx = ((event.clientX - drag.startX) / rect.width) * 100;
      const dy = ((event.clientY - drag.startY) / rect.height) * 100;
      let next = { ...drag.original };
      if (drag.mode === "move") {
        next.x = clamp(drag.original.x + dx, 0, 100 - drag.original.width);
        next.y = clamp(drag.original.y + dy, 0, 100 - drag.original.height);
        const snappedX = snap(next.x, [0, 50 - next.width / 2, 100 - next.width]);
        const snappedY = snap(next.y, [0, 50 - next.height / 2, 100 - next.height]);
        next.x = snappedX;
        next.y = snappedY;
        setGuides({
          x: Math.abs(snappedX - next.x) < 0.01 && [0, 50 - next.width / 2, 100 - next.width].includes(snappedX) ? snappedX : undefined,
          y: Math.abs(snappedY - next.y) < 0.01 && [0, 50 - next.height / 2, 100 - next.height].includes(snappedY) ? snappedY : undefined
        });
      } else if (drag.handle) {
        const { handle } = drag;
        let left = drag.original.x;
        let top = drag.original.y;
        let right = drag.original.x + drag.original.width;
        let bottom = drag.original.y + drag.original.height;
        if (handle.includes("w")) left = clamp(drag.original.x + dx, 0, right - MIN_SIZE);
        if (handle.includes("e")) right = clamp(drag.original.x + drag.original.width + dx, left + MIN_SIZE, 100);
        if (handle.includes("n")) top = clamp(drag.original.y + dy, 0, bottom - MIN_SIZE);
        if (handle.includes("s")) bottom = clamp(drag.original.y + drag.original.height + dy, top + MIN_SIZE, 100);
        next = { ...next, x: left, y: top, width: right - left, height: bottom - top };
        setGuides({});
      }
      onChange({ ...layout, slots: layout.slots.map((slot) => slot.id === next.id ? next : slot) });
    };
    const handlePointerUp = () => {
      dragRef.current = null;
      setGuides({});
    };
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [layout, onChange]);

  function beginDrag(event: ReactPointerEvent<HTMLElement>, slot: StudioLayoutSlot, mode: "move" | "resize", handle?: Handle) {
    if (saving) return;
    event.preventDefault();
    event.stopPropagation();
    setSelectedId(slot.id);
    dragRef.current = { slotId: slot.id, mode, handle, startX: event.clientX, startY: event.clientY, original: { ...slot } };
  }

  function nudge(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!selected || saving) return;
    const amount = event.shiftKey ? 1 : 0.25;
    const changes: Record<string, number> = { ArrowLeft: -amount, ArrowRight: amount, ArrowUp: -amount, ArrowDown: amount };
    const delta = changes[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = { ...selected };
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") next.x = clamp(next.x + delta, 0, 100 - next.width);
    else next.y = clamp(next.y + delta, 0, 100 - next.height);
    onChange({ ...layout, slots: layout.slots.map((slot) => slot.id === next.id ? next : slot) });
  }

  function addSlot(kind: LayoutSlotKind) {
    if (saving) return;
    const number = layout.slots.filter((slot) => slot.kind === kind).length + 1;
    const id = `${kind}-${Date.now()}`;
    const slot: StudioLayoutSlot = kind === "media"
      ? { id, kind, label: "Media / screen", x: 12, y: 12, width: 76, height: 76, zIndex: 1 }
      : kind === "guest-grid"
        ? { id, kind, label: `Guest grid ${number}`, x: 65, y: 65, width: 30, height: 28, zIndex: 3 }
        : { id, kind, label: `Camera ${number}`, x: 10, y: 10, width: 42, height: 42, zIndex: 4 };
    onChange({ ...layout, slots: [...layout.slots, slot] });
    setSelectedId(id);
  }

  function removeSelected() {
    if (saving || !selected || layout.slots.length <= 1) return;
    onChange({ ...layout, slots: layout.slots.filter((slot) => slot.id !== selected.id) });
    setSelectedId(layout.slots.find((slot) => slot.id !== selected.id)?.id ?? "camera");
  }

  return (
    <div className="layout-editor-overlay" role="dialog" aria-label="Custom video layout editor">
      <div className="layout-editor-toolbar">
        <div className="layout-editor-title"><Move size={15} /><strong>Edit layout</strong><span>{layout.name}</span></div>
        <div className="layout-editor-actions">
          <div className="layout-editor-add-wrap">
            <button type="button" className="layout-editor-button" aria-expanded={addMenuOpen} onClick={() => setAddMenuOpen((open) => !open)} disabled={saving}><Plus size={14} /> Add item</button>
            {addMenuOpen && <div className="layout-editor-add-menu open" role="menu">
              <button type="button" onClick={() => { addSlot("camera"); setAddMenuOpen(false); }}><Video size={14} /> Camera slot</button>
              <button type="button" onClick={() => { addSlot("guest-grid"); setAddMenuOpen(false); }}><Grid2X2 size={14} /> Dynamic camera grid</button>
              <button type="button" onClick={() => { addSlot("media"); setAddMenuOpen(false); }}><Image size={14} /> Media slot</button>
            </div>
            }
          </div>
          <button type="button" className="layout-editor-button" onClick={onReset} disabled={saving}><RotateCcw size={14} /> Reset</button>
          <button type="button" className="layout-editor-button" onClick={onCancel} disabled={saving}><X size={14} /> Cancel</button>
          <button type="button" className="layout-editor-button secondary" onClick={onSaveAsNew} disabled={saving}><Save size={14} /> Save as new</button>
          <button type="button" className="layout-editor-button primary" onClick={onSave} disabled={saving}><Save size={14} /> {saving ? "Saving…" : "Save"}</button>
        </div>
      </div>
      <div ref={canvasRef} className="layout-editor-canvas" onPointerDown={() => setSelectedId("")}>
        {guides.x !== undefined && <div className="layout-editor-guide vertical" style={{ left: `${guides.x}%` }} />}
        {guides.y !== undefined && <div className="layout-editor-guide horizontal" style={{ top: `${guides.y}%` }} />}
        {layout.slots.map((slot) => {
          const isSelected = slot.id === selected?.id;
          return (
            <div
              className={`layout-editor-slot ${isSelected ? "selected" : ""} kind-${slot.kind}`}
              key={slot.id}
              onClick={(event) => { event.stopPropagation(); setSelectedId(slot.id); }}
              onKeyDown={nudge}
              onPointerDown={(event) => beginDrag(event, slot, "move")}
              role="button"
              style={slotStyle(slot, isSelected)}
              tabIndex={0}
            >
              <span className="layout-editor-slot-label">{slot.kind === "camera" ? <Video size={14} /> : slot.kind === "guest-grid" ? <Grid2X2 size={14} /> : <Image size={14} />}{slot.label}</span>
              {isSelected && <>
                <span className="layout-editor-selection-actions"><button type="button" onClick={(event) => { event.stopPropagation(); removeSelected(); }} aria-label={`Delete ${slot.label}`}><Trash2 size={13} /></button></span>
                {(["nw", "n", "ne", "e", "se", "s", "sw", "w"] as Handle[]).map((handle) => (
                  <span className={`layout-editor-handle handle-${handle}`} key={handle} onPointerDown={(event) => beginDrag(event, slot, "resize", handle)} />
                ))}
              </>}
            </div>
          );
        })}
      </div>
      <div className={`layout-editor-help ${saveError ? "error" : ""}`} role={saveError ? "alert" : undefined} style={saveError ? { display: "block" } : undefined}>
        {saving ? "Saving this layout…" : saveError || "Drag to move · Drag handles to resize · Arrow keys nudge · Shift + arrows moves faster · Blue guides snap to center and edges"}
      </div>
    </div>
  );
}
