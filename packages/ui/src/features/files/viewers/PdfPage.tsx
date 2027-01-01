import { memo, useEffect, useRef, useState } from "react";
import { openWebLink } from "@/features/browser/openLink";
import { TextLayer, type PDFDocumentProxy } from "./pdfEngine";
import "./pdfPage.css";

/** The most pixels drawn for one page: past it WebKit draws nothing at all. */
const MAX_PIXELS = 32_000_000;

type PageLink = { box: { left: string; top: string; width: string; height: string }; url?: string; dest?: unknown };

/** One page of a PDF, drawn to its width. While another size is drawn the last one stands in, stretched. */
export const PdfPage = memo(function PdfPage({
  pdf,
  index,
  top,
  width,
  height,
  onRatio,
  onDest,
}: {
  pdf: PDFDocumentProxy;
  index: number;
  top: number;
  width: number;
  height: number;
  /** Hears the page's own shape, which its place was guessed without. */
  onRatio: (index: number, ratio: number) => void;
  /** A link to elsewhere in the document. */
  onDest: (dest: unknown) => void;
}) {
  const pictureRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [links, setLinks] = useState<PageLink[]>([]);

  useEffect(() => {
    let gone = false;
    let stop = () => {};
    const draw = async () => {
      const page = await pdf.getPage(index + 1);
      if (gone) return;
      const natural = page.getViewport({ scale: 1 });
      onRatio(index, natural.height / natural.width);
      const viewport = page.getViewport({ scale: width / natural.width });
      const uiZoom = Number(document.documentElement.style.getPropertyValue("--ui-zoom")) || 1;
      const sharp = Math.min(
        window.devicePixelRatio * uiZoom,
        Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height)),
      );
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width * sharp);
      canvas.height = Math.round(viewport.height * sharp);
      canvas.className = "block size-full";
      const drawing = page.render({ canvas, viewport, transform: [sharp, 0, 0, sharp, 0, 0] });
      stop = () => drawing.cancel();
      await drawing.promise;
      if (gone) return;
      free(pictureRef.current);
      pictureRef.current?.replaceChildren(canvas);

      const words = document.createElement("div");
      words.className = "pdf-text";
      const layer = new TextLayer({ textContentSource: page.streamTextContent(), container: words, viewport });
      stop = () => layer.cancel();
      const [notes] = await Promise.all([page.getAnnotations(), layer.render()]);
      if (gone) return;
      textRef.current?.style.setProperty("--total-scale-factor", String(viewport.scale));
      textRef.current?.replaceChildren(words);
      setLinks(
        notes
          .filter((note) => note.subtype === "Link" && (note.url || note.dest))
          .map((note) => {
            const [x1, y1] = natural.convertToViewportPoint(note.rect[0], note.rect[1]);
            const [x2, y2] = natural.convertToViewportPoint(note.rect[2], note.rect[3]);
            const share = (part: number, whole: number) => `${(part / whole) * 100}%`;
            return {
              url: note.url,
              dest: note.dest,
              box: {
                left: share(Math.min(x1, x2), natural.width),
                top: share(Math.min(y1, y2), natural.height),
                width: share(Math.abs(x2 - x1), natural.width),
                height: share(Math.abs(y2 - y1), natural.height),
              },
            };
          }),
      );
    };
    // Cancelled on the way out, or a page that can't be drawn: it stays blank.
    draw().catch(() => undefined);
    return () => {
      gone = true;
      stop();
    };
  }, [pdf, index, width, onRatio]);

  useEffect(() => {
    const picture = pictureRef.current;
    return () => free(picture);
  }, []);

  return (
    <div className="absolute inset-x-0 mx-auto bg-white ring-1 ring-border/50" style={{ top, width, height }}>
      <div ref={pictureRef} className="size-full" />
      <div ref={textRef} className="absolute inset-0" />
      {links.map((link, i) => (
        <a
          key={i}
          href={link.url ?? "#"}
          title={link.url}
          style={link.box}
          className="absolute rounded-sm focus-ring hover:bg-primary/10"
          onClick={(e) => {
            e.preventDefault();
            if (link.url) openWebLink(link.url, e);
            else onDest(link.dest);
          }}
        />
      ))}
    </div>
  );
});

/** WebKit holds on to a canvas's pixels long after it is gone, unless it has none. */
function free(picture: HTMLElement | null) {
  for (const canvas of picture?.querySelectorAll("canvas") ?? []) canvas.width = canvas.height = 0;
}
