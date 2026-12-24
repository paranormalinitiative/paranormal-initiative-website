/**
 * PDF page-to-canvas renderer for StudioFlow "Slides and PDFs" presentation.
 *
 * Uses pdf.js (pdfjs-dist) with a bundled worker to rasterize the CURRENT page
 * of a local PDF into an HTMLCanvasElement. The caller draws that canvas into
 * stage/compositor contexts the same way presented video/image frames are
 * drawn today.
 *
 * Local-only: the document never leaves the browser. No upload, no telemetry.
 */

import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// Configure the bundled worker once. The `?url` import lets Vite hash and ship
// the worker as its own asset, so no CDN is involved and the build stays local.
// The legacy shim keeps TypeScript happy when the module types were generated
// for a different packaging style.
const pdfjs = pdfjsLib as unknown as { GlobalWorkerOptions: { workerSrc: string } };
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type StudioPdfDocument = {
  url: string;
  doc: pdfjsLib.PDFDocumentProxy;
  pageCount: number;
  /** A4 landscape-ish default until the first page reports real dimensions. */
  pageWidth: number;
  pageHeight: number;
};

/** Load a local (blob/object URL) PDF. Throws on corrupted/empty files. */
export async function loadPdfDocument(url: string): Promise<StudioPdfDocument> {
  const raw = await fetch(url);
  if (!raw.ok) throw new Error(`Could not read the PDF (${raw.status}).`);
  const data = await raw.arrayBuffer();
  if (!data.byteLength) throw new Error("That PDF file is empty.");
  const doc = await pdfjsLib.getDocument({ data }).promise;
  const firstPage = await doc.getPage(1);
  const viewport = firstPage.getViewport({ scale: 1 });
  return {
    url,
    doc,
    pageCount: doc.numPages,
    pageWidth: Math.round(viewport.width),
    pageHeight: Math.round(viewport.height)
  };
}

/**
 * Render one page into a canvas sized to the page's aspect ratio.
 * `targetWidth` controls raster resolution; the compositor scales down.
 */
export async function renderPdfPage(
  pdf: StudioPdfDocument,
  pageNumber: number,
  targetWidth = 1920
): Promise<HTMLCanvasElement> {
  if (pageNumber < 1 || pageNumber > pdf.pageCount) {
    throw new Error(`Page ${pageNumber} is outside 1..${pdf.pageCount}.`);
  }
  const page = await pdf.doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = targetWidth / base.width;
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D rendering is unavailable.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  // pdfjs-dist 4.x typed RenderParameters does not (yet) accept the separate
  // `canvas` field; canvasContext + viewport is the supported call form.
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
}
