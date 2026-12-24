/**
 * A ```mermaid block, drawn. Drawing one means loading the code for its kind
 * of diagram, so it is asked for and arrives a moment later. The colours come
 * from the theme through CSS (.chat-diagram), so one drawing suits them all.
 */

const MAX_KEPT = 300;

/** By source: the drawing, or null for a block that can't be drawn. */
const drawn = new Map<string, string | null>();
const drawing = new Map<string, Promise<string | null>>();
let made = 0;

/** The drawing of a block: null when there is none to be had, undefined when it hasn't been tried. */
export const drawnDiagram = (source: string): string | null | undefined => drawn.get(source);

export function drawDiagram(source: string): Promise<string | null> {
  const done = drawn.get(source);
  if (done !== undefined) return Promise.resolve(done);
  let work = drawing.get(source);
  if (!work) {
    work = draw(source).then((svg) => {
      if (drawn.size >= MAX_KEPT) drawn.clear();
      drawn.set(source, svg);
      drawing.delete(source);
      return svg;
    });
    drawing.set(source, work);
  }
  return work;
}

async function draw(source: string): Promise<string | null> {
  try {
    const [svg, { default: DOMPurify }] = await Promise.all([renderDiagram(source), import("dompurify")]);
    // A reply can quote a diagram from anywhere (a pull request, a page), so
    // it is cleaned of anything that could run, fetch or navigate.
    return (
      DOMPurify.sanitize(svg, {
        USE_PROFILES: { svg: true, svgFilters: true },
        FORBID_TAGS: ["a", "image", "foreignObject", "style"],
        FORBID_ATTR: ["href", "xlink:href", "src", "srcset"],
      }) || null
    );
  } catch {
    // Not a diagram this can draw: it stays as its text.
    return null;
  }
}

/** The library's own drawing, before it is cleaned. Throws on anything that isn't a diagram. */
export async function renderDiagram(source: string): Promise<string> {
  const { renderAsync } = await import("pele/lazy");
  made += 1;
  // Two diagrams in one conversation mustn't share the names their parts are
  // referred to by.
  const { svg } = await renderAsync(source, { links: false, images: false, idPrefix: `diagram${made}-` });
  return svg;
}
