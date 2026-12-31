import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AnimatePresence } from "motion/react";
import { AlertCircle, Eye, FileWarning, Globe, Loader2, Pencil } from "lucide-react";
import type { editor as MonacoEditor } from "monaco-editor";
import { DocumentNotice } from "@/components/DocumentNotice";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { registerFindHandler } from "@/lib/findController";
import { formatBytes } from "@/lib/formatBytes";
import { isDirty } from "@/lib/textDocument";
import { useUI } from "@/store/ui";
import type { TabReveal } from "@/store/types";
import { CodeEditor, NO_NEWS } from "./CodeEditor";
import { CompareView } from "./CompareView";
import { documents } from "./documents";
import { openPageInBrowser } from "./fileActions";
import { FileHistoryDialog } from "./FileHistoryButton";
import { languageOf, mediaKindOf, previewKindOf } from "./fileKinds";
import { FileMenu } from "./FileMenu";
import { FilePreview } from "./FilePreview";
import { FileTrail } from "./FileTrail";
import { focusesPreview, isPreviewKey, isSaveKey, savesFile } from "./fileViewerKeys";
import { useLspNotice } from "./lspNotices";
import { LspNoticeBar } from "./LspNoticeBar";
import { resolveFileGitTarget, resolveFileTabAbsPath } from "./open";
import { useFileCheckout } from "./useFileCheckout";
import { useFileDocument, useFileValue } from "./useFileDocument";
import { MediaViewer } from "./viewers/MediaViewer";

const TYPED_IN = 'input, textarea, [contenteditable="true"]';
const OPEN_DIALOG = '[role="dialog"]:not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"])';

/** A file in a tab. It is for that file as long as it is mounted: another one is another tab. */
export function FileViewer({
  projectId,
  repoPath,
  path,
  reveal,
  shown,
  isFront,
  source,
  onSource,
  onEdited,
  onClose,
}: {
  projectId: string | null;
  repoPath?: string;
  path: string;
  reveal: TabReveal | undefined;
  /** False while another tab of its pane is in front. */
  shown: boolean;
  /** Whether ⌘F and ⌘S are for this file: others may be open beside it. */
  isFront: () => boolean;
  /** As text, for a file that can also be shown rendered. */
  source: boolean;
  onSource: (on: boolean) => void;
  /** Text was typed in it. */
  onEdited: () => void;
  onClose: () => void;
}) {
  const projects = useUI((s) => s.projects);
  const absPath = useMemo(() => resolveFileTabAbsPath({ projectId, repoPath, path }), [projectId, repoPath, path, projects]);
  const gitTarget = useMemo(
    () => resolveFileGitTarget({ projectId, repoPath, path }, projects),
    [projectId, repoPath, path, projects],
  );
  const projectPath = repoPath || projects.find((p) => p.id === projectId)?.path || "";
  const elsewhere = !projectId || !!repoPath;
  const checkout = useFileCheckout(projectId, repoPath ?? "", absPath);
  const media = mediaKindOf(path);
  const file = useFileDocument(absPath, !media && shown, checkout?.root);

  const loaded = useFileValue(file, (f) => f.doc.getSnapshot().loaded);
  const disk = useFileValue(file, (f) => f.doc.getSnapshot().disk);
  const error = useFileValue(file, (f) => f.doc.getSnapshot().error);
  const dirty = useFileValue(file, (f) => isDirty(f.doc.getSnapshot()));
  const lastRead = useFileValue(file, (f) => f.reads().last);

  const previewKind = previewKindOf(path);
  const preview = source ? null : previewKind;
  const [comparing, setComparing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editor, setEditor] = useState<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const [server, setServer] = useState(NO_NEWS);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const toggledToCode = useRef(false);
  const notice = useLspNotice(checkout?.id ?? null, languageOf(path));

  useEffect(() => {
    if (disk.kind !== "changed") setComparing(false);
  }, [disk.kind]);

  // Move focus into the rendered preview once it is on screen (or toggled back
  // from code) so ⌘F and ⇧⌘V reach the file rather than staying on the tree.
  useEffect(() => {
    if (!loaded || !preview) return;
    const raf = window.requestAnimationFrame(() => {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const inViewer = !!active && !!rootRef.current?.contains(active);
      if (
        !focusesPreview({
          loaded,
          preview: !!preview,
          isFront: isFront(),
          inViewer,
          typingElsewhere: !inViewer && !!active?.closest(TYPED_IN),
          overlayOpen: document.querySelector(OPEN_DIALOG) !== null,
        })
      ) {
        return;
      }
      rootRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [loaded, preview, isFront]);

  useEffect(() => {
    if (!editor || !toggledToCode.current) return;
    toggledToCode.current = false;
    if (isFront()) editor.focus();
  }, [editor, isFront]);

  const edited = useRef(onEdited);
  edited.current = onEdited;
  useEffect(() => {
    if (dirty) edited.current();
  }, [dirty]);

  // Find in the text is the editor's own; how a file looks has its own too.
  useEffect(() => {
    if (!editor) return;
    return registerFindHandler(
      "editor",
      () => {
        editor.focus();
        void editor.getAction("actions.find")?.run();
        return true;
      },
      isFront,
    );
  }, [editor, isFront]);

  // ⌘S saves whatever part of the tab has the focus, a rendered view included.
  useEffect(() => {
    if (!loaded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !isSaveKey(e)) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      const inViewer = !!target && !!rootRef.current?.contains(target);
      if (!savesFile({ inViewer, isFront: isFront(), typingElsewhere: !!target?.closest(TYPED_IN) })) return;
      e.preventDefault();
      e.stopPropagation();
      void file.doc.save("save");
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [loaded, file, isFront]);

  if (media) {
    return (
      <MediaViewer kind={media} path={path} absPath={absPath} gitTarget={gitTarget} checkout={checkout} shown={shown} />
    );
  }

  if (!loaded) {
    if (error || lastRead?.kind === "error") {
      return <EmptyState icon={AlertCircle} title="Couldn’t open this file" description={error || lastRead?.error} />;
    }
    if (lastRead?.kind === "too-large") {
      return (
        <EmptyState
          icon={FileWarning}
          title="File too large to open"
          description={`This file is ${formatBytes(lastRead.size ?? 0, { mbDecimals: 2 })}.`}
        />
      );
    }
    if (lastRead?.kind === "binary") {
      return (
        <EmptyState
          icon={FileWarning}
          title="Binary file"
          description={`${formatBytes(lastRead.size ?? 0, { mbDecimals: 2 })} that can’t be edited here.`}
        />
      );
    }
    return <DelayedLoading label="Loading file…" />;
  }

  const togglePreview = () => {
    toggledToCode.current = !!preview;
    onSource(!!preview);
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (!previewKind || !isPreviewKey(e.nativeEvent)) return;
    e.preventDefault();
    e.stopPropagation();
    togglePreview();
  };

  return (
    // Focusable, so its keys work after a click on rendered text.
    <div
      ref={rootRef}
      tabIndex={-1}
      // Rendered, it takes the keyboard itself; else the editor does.
      data-tab-focus={preview ? "" : undefined}
      onKeyDown={onKeyDown}
      className="flex h-full min-h-0 flex-col bg-panel outline-none"
    >
      <FileMenu absPath={absPath} path={path} gitTarget={gitTarget} onHistory={() => setHistoryOpen(true)}>
        <FileTrail checkout={checkout} path={checkout?.path ?? path} editor={editor} serverReady={server.ready}>
          {error ? <span className="max-w-72 truncate text-destructive" data-truncate-title={error}>{error}</span> : null}
          {server.installing ? (
            <span className="inline-flex max-w-72 items-center gap-1">
              <Loader2 className="size-3 shrink-0 animate-spin" />
              <span className="truncate" data-truncate-title={server.installing}>{server.installing}</span>
            </span>
          ) : null}
          {server.issues > 0 ? (
            <span className="px-1 tabular-nums">
              {server.issues} {server.issues === 1 ? "issue" : "issues"}
            </span>
          ) : null}
          <span ref={setBar} className="flex items-center gap-0.5 empty:hidden" />
          {/\.html?$/i.test(path) ? (
            <IconButton label="Open in the browser" onClick={() => openPageInBrowser(projectId, absPath)}>
              <Globe />
            </IconButton>
          ) : null}
          {previewKind ? (
            <IconButton label={`${preview ? "Edit" : "Open preview"} (⇧⌘V)`} onClick={togglePreview}>
              {preview ? <Pencil /> : <Eye />}
            </IconButton>
          ) : null}
        </FileTrail>
      </FileMenu>
      <DocumentNotice
        disk={disk}
        comparing={comparing}
        onCompare={() => setComparing((on) => !on)}
        onKeepMine={() => void file.doc.save("mine")}
        onUseTheirs={file.doc.useTheirs}
        onSave={() => void file.doc.save("save")}
        onDiscard={() => {
          // Nothing to go back to: the tab goes with the text.
          documents.drop(absPath);
          onClose();
        }}
      />
      {notice && !preview ? <LspNoticeBar notice={notice} /> : null}
      <div className="relative min-h-0 flex-1">
        {preview ? (
          <FilePreview
            file={file}
            kind={preview}
            projectId={elsewhere ? null : projectId}
            repoPath={repoPath && !path.startsWith("/") ? repoPath : undefined}
            path={path}
            bar={bar}
            shown={shown}
            isFront={isFront}
            onRestoreFocus={() => rootRef.current?.focus({ preventScroll: true })}
          />
        ) : (
          <CodeEditor
            file={file}
            path={path}
            absPath={absPath}
            projectId={elsewhere ? null : projectId}
            projectPath={projectPath}
            checkout={checkout}
            gitTarget={gitTarget}
            reveal={reveal}
            onEditor={setEditor}
            onServer={setServer}
            onSave={() => void file.doc.save("save")}
            onHistory={() => gitTarget && setHistoryOpen(true)}
          />
        )}
        {comparing && disk.kind === "changed" && disk.text !== null ? <CompareView file={file} theirs={disk.text} /> : null}
      </div>
      <AnimatePresence>
        {historyOpen && gitTarget ? (
          <FileHistoryDialog
            open
            onOpenChange={setHistoryOpen}
            projectId={gitTarget.projectId}
            repoPath={gitTarget.repoPath}
            path={gitTarget.relPath}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
