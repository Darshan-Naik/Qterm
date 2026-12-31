import { TableFile } from "./viewers/TableFile";
import type { OpenDocument } from "./documentShelf";
import { MarkdownFile } from "./MarkdownFile";
import { SvgPreview } from "./SvgPreview";
import { useFileValue } from "./useFileDocument";
import type { PreviewKind } from "./fileKinds";

/** A text file as it looks rather than as it is written, unsaved edits included. */
export function FilePreview({
  file,
  kind,
  projectId,
  repoPath,
  path,
  bar,
  shown,
  isFront,
  onRestoreFocus,
}: {
  file: OpenDocument;
  kind: PreviewKind;
  projectId: string | null;
  repoPath: string | undefined;
  path: string;
  bar: HTMLElement | null;
  /** False while another tab of its pane is in front. */
  shown: boolean;
  isFront: () => boolean;
  onRestoreFocus?: () => void;
}) {
  const source = useFileValue(file, (f) => f.doc.getSnapshot().text);
  switch (kind) {
    case "markdown":
      return (
        <MarkdownFile
          source={source}
          projectId={projectId}
          repoPath={repoPath}
          path={path}
          shown={shown}
          isFront={isFront}
          onRestoreFocus={onRestoreFocus}
        />
      );
    case "table":
      return <TableFile source={source} path={path} bar={bar} isFront={isFront} onRestoreFocus={onRestoreFocus} />;
    case "svg":
      return <SvgPreview source={source} name={path.split("/").pop() || path} bar={bar} />;
  }
}
