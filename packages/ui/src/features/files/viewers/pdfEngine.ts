// WebKit in older versions of macOS lacks what the plain build relies on.
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export type { PDFDocumentProxy } from "pdfjs-dist";
export { TextLayer } from "pdfjs-dist/legacy/build/pdf.mjs";

/**
 * What only some documents need, each read when one does: character maps for
 * text whose fonts aren't inside, decoders for scans.
 */
const ASSETS = import.meta.glob<string>(
  [
    "../../../../node_modules/pdfjs-dist/cmaps/*.bcmap",
    "../../../../node_modules/pdfjs-dist/wasm/openjpeg.wasm",
    "../../../../node_modules/pdfjs-dist/wasm/jbig2.wasm",
  ],
  { query: "?url&no-inline", import: "default", eager: true },
);
const assetUrls = new Map(Object.entries(ASSETS).map(([path, url]) => [path.split("/").pop() ?? path, url]));

class BundledAssets {
  async fetch({ filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = assetUrls.get(filename);
    if (!url) throw new Error(`No ${filename}`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Couldn't read ${filename}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}

/** Starts reading a PDF; `destroy()` stops, or lets go of what was read. */
export function openPdf(url: string) {
  return pdfjs.getDocument({ url, BinaryDataFactory: BundledAssets, useWorkerFetch: false });
}
