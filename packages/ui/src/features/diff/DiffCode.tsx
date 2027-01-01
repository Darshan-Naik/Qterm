import { codeClass } from "./rowLook";

/** A row's text; `html` is it coloured, with its changed words marked, when ready (see useDiffHighlight). */
export function DiffCode({
  text,
  html,
  wrap,
  findable = true,
}: {
  text: string;
  html?: string;
  wrap: boolean;
  /** Whether find looks in it: not in a hunk's header. */
  findable?: boolean;
}) {
  const found = findable ? { "data-find-text": "" } : null;
  return html && text ? (
    <span {...found} className={codeClass(wrap)} dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span {...found} className={codeClass(wrap)}>
      {text || " "}
    </span>
  );
}
