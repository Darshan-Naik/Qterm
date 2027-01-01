import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { FileWarning } from "lucide-react";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { PdfControls } from "./PdfControls";
import { openPdf, type PDFDocumentProxy } from "./pdfEngine";
import { clampZoom, columnHeight, layoutPages, pageInView, pagesBetween, pageWidth, PAGE_GAP } from "./pdfLayout";
import { PdfPage } from "./PdfPage";

/** How far one press of a zoom button goes. */
const BUTTON_ZOOM = 1.2;
/** US Letter, until the first page says otherwise. */
const USUAL_RATIO = 11 / 8.5;

type Opened = { pdf: PDFDocumentProxy; ratio: number } | { failed: string } | null;

/**
 * A PDF as one column of pages, fitted to the pane's width. Only the pages near
 * what is in view are drawn, so a long one opens as fast as a short one.
 */
export function PdfView({
  url,
  bar,
}: {
  url: string;
  /** The end of the bar above it, for the controls. */
  bar: HTMLElement | null;
}) {
  const [opened, setOpened] = useState<Opened>(null);
  useEffect(() => {
    let gone = false;
    setOpened(null);
    const task = openPdf(url);
    task.promise
      .then(async (pdf) => {
        const { width, height } = (await pdf.getPage(1)).getViewport({ scale: 1 });
        if (!gone) setOpened({ pdf, ratio: height / width || USUAL_RATIO });
      })
      .catch((e: { name?: string }) => {
        if (gone) return;
        setOpened({ failed: e?.name === "PasswordException" ? "This PDF needs a password" : "This PDF can’t be shown" });
      });
    return () => {
      gone = true;
      void task.destroy();
    };
  }, [url]);

  if (!opened) return <DelayedLoading label="Loading…" />;
  if ("failed" in opened) return <EmptyState icon={FileWarning} title={opened.failed} />;
  return <PdfPages pdf={opened.pdf} firstRatio={opened.ratio} bar={bar} />;
}

function PdfPages({ pdf, firstRatio, bar }: { pdf: PDFDocumentProxy; firstRatio: number; bar: HTMLElement | null }) {
  const count = pdf.numPages;
  const paneRef = useRef<HTMLDivElement>(null);
  const [pane, setPane] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [ratios, setRatios] = useState<ReadonlyMap<number, number>>(new Map());
  const [scroll, setScroll] = useState(0);
  // Set outright by a jump: a short last page never gets to the top of the pane.
  const [current, setCurrent] = useState(0);

  const width = pageWidth(pane.w, zoom);
  const pages = useMemo(
    () => layoutPages(count, width, (i) => ratios.get(i) ?? firstRatio),
    [count, width, ratios, firstRatio],
  );

  useLayoutEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    const measure = () => setPane({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Another size keeps the same words in the middle of the pane.
  const drawn = useRef(pages);
  useLayoutEffect(() => {
    const el = paneRef.current;
    const was = drawn.current;
    drawn.current = pages;
    if (!el || was === pages || was.length === 0 || width === 0) return;
    const middle = el.scrollTop + el.clientHeight / 2;
    const [at] = pagesBetween(was, middle, middle);
    if (was[at].height === 0) return;
    const along = (middle - was[at].top) / was[at].height;
    el.scrollTop = el.scrollTop === 0 ? 0 : pages[at].top + along * pages[at].height - el.clientHeight / 2;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
  }, [pages, width]);

  const onRatio = useCallback(
    (index: number, ratio: number) =>
      setRatios((was) => (Math.abs((was.get(index) ?? firstRatio) - ratio) < 0.001 ? was : new Map(was).set(index, ratio))),
    [firstRatio],
  );

  const goTo = useCallback(
    (page: number) => {
      const index = Math.min(count, Math.max(1, page)) - 1;
      paneRef.current?.scrollTo({ top: drawn.current[index].top - PAGE_GAP });
      setCurrent(index);
    },
    [count],
  );
  const onDest = useCallback(
    async (dest: unknown) => {
      const place = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
      if (!Array.isArray(place)) return;
      goTo((typeof place[0] === "number" ? place[0] : await pdf.getPageIndex(place[0])) + 1);
    },
    [pdf, goTo],
  );

  const zoomBy = (factor: number) => setZoom((z) => clampZoom(z * factor));
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") zoomBy(BUTTON_ZOOM);
    else if (e.key === "-") zoomBy(1 / BUTTON_ZOOM);
    else if (e.key === "0") setZoom(1);
    else if (e.key === "PageDown") goTo(current + 2);
    else if (e.key === "PageUp") goTo(current);
    else return;
    e.preventDefault();
  };

  // A pane's height either way, so a page is there by the time it is scrolled to.
  const [first, last] = pagesBetween(pages, scroll - pane.h, scroll + 2 * pane.h);
  return (
    <>
      <div
        ref={paneRef}
        data-tab-focus=""
        tabIndex={-1}
        onKeyDown={onKeyDown}
        onScroll={(e) => {
          const { scrollTop, clientHeight } = e.currentTarget;
          setScroll(scrollTop);
          setCurrent(pageInView(pages, scrollTop, clientHeight));
        }}
        className="h-full w-full overflow-auto bg-muted/30 outline-none"
      >
        <div className="relative" style={{ height: columnHeight(pages), minWidth: width + 2 * PAGE_GAP }}>
          {width > 0
            ? pages.slice(first, last + 1).map((page, i) => (
                <PdfPage
                  key={first + i}
                  pdf={pdf}
                  index={first + i}
                  top={page.top}
                  width={width}
                  height={page.height}
                  onRatio={onRatio}
                  onDest={onDest}
                />
              ))
            : null}
        </div>
      </div>
      {bar
        ? createPortal(
            <PdfControls
              page={current + 1}
              count={count}
              percent={Math.round(zoom * 100)}
              onPage={goTo}
              onOut={() => zoomBy(1 / BUTTON_ZOOM)}
              onIn={() => zoomBy(BUTTON_ZOOM)}
              onFit={() => setZoom(1)}
            />,
            bar,
          )
        : null}
    </>
  );
}
