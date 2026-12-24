export type StudioNovaSlideElement =
  | { id: string; kind: "text"; x: number; y: number; width: number; height: number; text: string; fontSize: number; fill: string; fontFamily?: string; fontWeight?: number; fontStyle?: "normal" | "italic"; align?: "left" | "center" | "right" }
  | { id: string; kind: "rect"; x: number; y: number; width: number; height: number; fill: string; shape?: "rect" | "roundRect" | "ellipse" }
  | { id: string; kind: "line"; x: number; y: number; width: number; height: number; stroke: string; strokeWidth: number }
  | { id: string; kind: "image"; x: number; y: number; width: number; height: number; placeholder: string; src?: string; alt?: string }
  | { id: string; kind: "table"; x: number; y: number; width: number; height: number; rows: string[][]; headerFill?: string; cellFill?: string; stroke?: string }
  | { id: string; kind: "chart"; x: number; y: number; width: number; height: number; title: string; chartType: "bar" | "line" | "pie"; data: Array<{ label: string; value: number }>; accent?: string };

export interface StudioNovaPresentation {
  id: string;
  title: string;
  width: number;
  height: number;
  slides: Array<{ id: string; background: string; elements: StudioNovaSlideElement[]; speakerNotes?: string }>;
}

type ImageEntry = { status: "loading" | "loaded" | "failed"; image?: HTMLImageElement };
const imageCache = new Map<string, ImageEntry>();

export function parseStudioNovaPresentation(value: unknown): StudioNovaPresentation | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<StudioNovaPresentation>;
  if (typeof candidate.id !== "string" || typeof candidate.title !== "string" || !Number.isFinite(candidate.width) || !Number.isFinite(candidate.height) || !Array.isArray(candidate.slides) || candidate.slides.length === 0) return null;
  const slides = candidate.slides.flatMap((slide) => {
    if (!slide || typeof slide !== "object" || typeof slide.id !== "string" || typeof slide.background !== "string" || !Array.isArray(slide.elements)) return [];
    return [{ id: slide.id, background: slide.background, speakerNotes: typeof slide.speakerNotes === "string" ? slide.speakerNotes : "", elements: slide.elements.filter(isRenderableElement) }];
  });
  const width = typeof candidate.width === "number" ? candidate.width : 1;
  const height = typeof candidate.height === "number" ? candidate.height : 1;
  return slides.length > 0 ? { id: candidate.id.slice(0, 160), title: candidate.title.slice(0, 160), width: Math.max(1, width), height: Math.max(1, height), slides } : null;
}

function isRenderableElement(value: unknown): value is StudioNovaSlideElement {
  if (!value || typeof value !== "object") return false;
  const element = value as Record<string, unknown>;
  if (typeof element.id !== "string" || typeof element.kind !== "string") return false;
  if (!["text", "rect", "line", "image", "table", "chart"].includes(element.kind)) return false;
  return ["x", "y", "width", "height"].every((key) => typeof element[key] === "number" && Number.isFinite(element[key]));
}

function loadImage(src: string): ImageEntry {
  const existing = imageCache.get(src);
  if (existing) return existing;
  const entry: ImageEntry = { status: "loading" };
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.onload = () => { entry.status = "loaded"; entry.image = image; };
  image.onerror = () => { entry.status = "failed"; };
  image.src = src;
  imageCache.set(src, entry);
  return entry;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.roundRect(x, y, width, height, r);
  context.fill();
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  return text.split("\n").flatMap((paragraph) => {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) return [""];
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && context.measureText(next).width > maxWidth) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    return lines;
  });
}

function drawText(context: CanvasRenderingContext2D, element: Extract<StudioNovaSlideElement, { kind: "text" }>) {
  const fontSize = Math.max(8, element.fontSize || 16);
  context.font = `${element.fontStyle === "italic" ? "italic " : ""}${element.fontWeight || 400} ${fontSize}px ${element.fontFamily || "Inter, system-ui, sans-serif"}`;
  context.fillStyle = element.fill || "#1d281f";
  context.textAlign = element.align || "left";
  context.textBaseline = "top";
  const lines = wrapText(context, element.text || "", Math.max(12, element.width - 16));
  const lineHeight = fontSize * 1.2;
  const startX = element.align === "center" ? element.x + element.width / 2 : element.align === "right" ? element.x + element.width - 8 : element.x + 8;
  const maxLines = Math.max(1, Math.floor(element.height / lineHeight));
  lines.slice(0, maxLines).forEach((line, index) => context.fillText(line, startX, element.y + 8 + index * lineHeight));
}

function drawTable(context: CanvasRenderingContext2D, element: Extract<StudioNovaSlideElement, { kind: "table" }>) {
  const rowCount = Math.max(1, element.rows.length);
  const columnCount = Math.max(1, ...element.rows.map((row) => row.length));
  const cellWidth = element.width / columnCount;
  const cellHeight = element.height / rowCount;
  context.fillStyle = element.cellFill || "#f4f7f2";
  context.fillRect(element.x, element.y, element.width, element.height);
  element.rows.forEach((row, rowIndex) => {
    if (rowIndex === 0) {
      context.fillStyle = element.headerFill || "#2f5f48";
      context.fillRect(element.x, element.y + rowIndex * cellHeight, element.width, cellHeight);
    }
    row.forEach((value, columnIndex) => {
      context.fillStyle = rowIndex === 0 ? "#ffffff" : "#1d281f";
      context.font = `${rowIndex === 0 ? 700 : 400} 16px Inter, system-ui, sans-serif`;
      context.textAlign = "left";
      context.textBaseline = "middle";
      context.fillText(value, element.x + columnIndex * cellWidth + 7, element.y + rowIndex * cellHeight + cellHeight / 2, cellWidth - 14);
    });
  });
  context.strokeStyle = element.stroke || "#9bb6a5";
  context.lineWidth = 1;
  context.strokeRect(element.x, element.y, element.width, element.height);
  for (let row = 1; row < rowCount; row++) { context.beginPath(); context.moveTo(element.x, element.y + row * cellHeight); context.lineTo(element.x + element.width, element.y + row * cellHeight); context.stroke(); }
  for (let column = 1; column < columnCount; column++) { context.beginPath(); context.moveTo(element.x + column * cellWidth, element.y); context.lineTo(element.x + column * cellWidth, element.y + element.height); context.stroke(); }
}

function drawChart(context: CanvasRenderingContext2D, element: Extract<StudioNovaSlideElement, { kind: "chart" }>) {
  const accent = element.accent || "#2f5f48";
  context.fillStyle = "#f4f7f2";
  context.strokeStyle = "#9bb6a5";
  context.lineWidth = 2;
  roundedRect(context, element.x, element.y, element.width, element.height, 8);
  context.fillStyle = "#1d281f";
  context.font = "700 20px Inter, system-ui, sans-serif";
  context.textAlign = "left";
  context.textBaseline = "top";
  context.fillText(element.title, element.x + 18, element.y + 12, element.width - 36);
  const max = Math.max(1, ...element.data.map((point) => point.value));
  const chartX = element.x + 36;
  const chartY = element.y + 52;
  const chartWidth = Math.max(20, element.width - 72);
  const chartHeight = Math.max(20, element.height - 92);
  if (element.chartType === "pie") {
    const radius = Math.min(chartWidth, chartHeight) * 0.36;
    let start = -Math.PI / 2;
    element.data.forEach((point, index) => {
      const end = start + (point.value / Math.max(1, element.data.reduce((sum, item) => sum + item.value, 0))) * Math.PI * 2;
      context.beginPath(); context.moveTo(chartX + chartWidth / 2, chartY + chartHeight / 2); context.arc(chartX + chartWidth / 2, chartY + chartHeight / 2, radius, start, end); context.closePath(); context.fillStyle = index % 2 ? accent : "#78b898"; context.fill(); start = end;
    });
    return;
  }
  const step = chartWidth / Math.max(1, element.data.length);
  context.strokeStyle = "rgba(29,40,31,.25)"; context.lineWidth = 1;
  context.beginPath(); context.moveTo(chartX, chartY + chartHeight); context.lineTo(chartX + chartWidth, chartY + chartHeight); context.stroke();
  context.fillStyle = accent;
  element.data.forEach((point, index) => {
    const valueHeight = chartHeight * (point.value / max);
    const x = chartX + index * step + step * 0.2;
    if (element.chartType === "line") {
      const px = chartX + index * step + step / 2;
      const py = chartY + chartHeight - valueHeight;
      if (index === 0) context.beginPath(); else context.lineTo(px, py);
      if (index === 0) context.moveTo(px, py);
      context.strokeStyle = accent; context.lineWidth = 4; context.stroke(); context.beginPath(); context.arc(px, py, 5, 0, Math.PI * 2); context.fill();
    } else context.fillRect(x, chartY + chartHeight - valueHeight, step * 0.6, valueHeight);
    context.fillStyle = "#1d281f"; context.font = "12px Inter, system-ui, sans-serif"; context.textAlign = "center"; context.textBaseline = "top";
    context.fillText(point.label, chartX + index * step + step / 2, chartY + chartHeight + 8, step);
    context.fillStyle = accent;
  });
}

export function drawNovaPresentationSlide(context: CanvasRenderingContext2D, presentation: StudioNovaPresentation, slideIndex: number, width: number, height: number) {
  const slide = presentation.slides[Math.max(0, Math.min(presentation.slides.length - 1, slideIndex))];
  if (!slide) return;
  const scale = Math.min(width / presentation.width, height / presentation.height);
  const offsetX = (width - presentation.width * scale) / 2;
  const offsetY = (height - presentation.height * scale) / 2;
  context.save();
  context.fillStyle = "#090d0b";
  context.fillRect(0, 0, width, height);
  context.translate(offsetX, offsetY);
  context.scale(scale, scale);
  context.fillStyle = slide.background || "#ffffff";
  context.fillRect(0, 0, presentation.width, presentation.height);
  slide.elements.forEach((element) => {
    context.save();
    if (element.kind === "text") drawText(context, element);
    else if (element.kind === "rect") {
      context.fillStyle = element.fill || "#2f5f48";
      if (element.shape === "ellipse") { context.beginPath(); context.ellipse(element.x + element.width / 2, element.y + element.height / 2, element.width / 2, element.height / 2, 0, 0, Math.PI * 2); context.fill(); }
      else if (element.shape === "roundRect") roundedRect(context, element.x, element.y, element.width, element.height, 18);
      else context.fillRect(element.x, element.y, element.width, element.height);
    } else if (element.kind === "line") {
      context.strokeStyle = element.stroke || "#53645a"; context.lineWidth = element.strokeWidth || 2; context.lineCap = "round"; context.beginPath(); context.moveTo(element.x, element.y); context.lineTo(element.x + element.width, element.y + element.height); context.stroke();
    } else if (element.kind === "image") {
      if (element.src) {
        const entry = loadImage(element.src);
        if (entry.status === "loaded" && entry.image) context.drawImage(entry.image, element.x, element.y, element.width, element.height);
        else { context.strokeStyle = "#53645a"; context.setLineDash([8, 6]); context.strokeRect(element.x, element.y, element.width, element.height); context.setLineDash([]); context.fillStyle = "#53645a"; context.font = "18px Inter, system-ui, sans-serif"; context.textAlign = "center"; context.textBaseline = "middle"; context.fillText(element.placeholder || "Image", element.x + element.width / 2, element.y + element.height / 2); }
      }
    } else if (element.kind === "table") drawTable(context, element);
    else if (element.kind === "chart") drawChart(context, element);
    context.restore();
  });
  context.restore();
}
