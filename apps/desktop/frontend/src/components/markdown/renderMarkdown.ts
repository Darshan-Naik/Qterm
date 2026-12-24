import createDOMPurify from "dompurify";
import { marked } from "marked";
import { frontMatterAsCode, headingId } from "./links";

// Documents come from anywhere (a cloned repo, a pull request), so what they
// render to is cleaned before it is shown. Its own instance: the hooks below
// are not for other users of the library.
const purify = createDOMPurify(window);

// Classes and styles could dress a document up as the app itself. A code
// block's language is the one class anything here reads.
purify.addHook("uponSanitizeAttribute", (node, data) => {
  if (data.attrName !== "class") return;
  if (node.nodeName !== "CODE" || !/^language-[\w+#.-]+$/.test(data.attrValue)) data.keepAttr = false;
});

const CLEAN = {
  FORBID_TAGS: ["style", "form", "button", "textarea", "select", "option", "dialog", "audio", "video"],
  FORBID_ATTR: ["style", "id", "name", "autoplay", "srcset"],
};

/**
 * GitHub-flavoured markdown as safe HTML. With breaks, a line break in the
 * source is one on the page, as in comments.
 */
export function renderMarkdown(source: string, opts: { breaks?: boolean } = {}): string {
  const html = marked.parse(frontMatterAsCode(source), { async: false, gfm: true, breaks: opts.breaks ?? false });
  return purify.sanitize(html, CLEAN);
}

/** Finds the heading an in-page link names. */
export function findHeading(root: HTMLElement, id: string): HTMLElement | null {
  const seen = new Map<string, number>();
  for (const heading of root.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6")) {
    const base = headingId(heading.textContent ?? "");
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    if ((count ? `${base}-${count}` : base) === id.toLowerCase()) return heading;
  }
  return null;
}
