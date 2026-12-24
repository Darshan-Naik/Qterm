import { useCallback, useEffect, useState, type RefObject } from "react";
import type { DiffLine } from "@/features/diff";
import { sideOf } from "./locateNote";

/** Rows covered by selected text, and where under it a button can go. */
export type RowSelection = { start: number; end: number; top: number; left: number };

const BUTTON_WIDTH = 160;

/** Marks a row for the selection to find: put it on each row's element. */
export const rowAttr = (index: number) => ({ "data-diff-row": index });

function rowOf(node: Node | null): number | null {
  const el = node instanceof Element ? node : node?.parentElement;
  const row = el?.closest("[data-diff-row]");
  return row ? Number(row.getAttribute("data-diff-row")) : null;
}

/** Text selected across a diff's rows. A note is about one version of the file, so the first row's decides. */
export function useRowSelection(ref: RefObject<HTMLElement | null>, lines: readonly DiffLine[]) {
  const [selection, setSelection] = useState<RowSelection | null>(null);

  const read = useCallback(() => {
    const picked = window.getSelection();
    const body = ref.current;
    if (!picked || picked.isCollapsed || !body?.contains(picked.anchorNode)) {
      setSelection(null);
      return;
    }
    const a = rowOf(picked.anchorNode);
    const b = rowOf(picked.focusNode);
    if (a === null || b === null) return;
    const start = Math.min(a, b);
    let end = start;
    for (let i = start; i <= Math.max(a, b); i++) {
      if (lines[i].kind !== "hunk" && sideOf(lines[i]) === sideOf(lines[start])) end = i;
    }
    const text = picked.getRangeAt(0).getBoundingClientRect();
    const box = body.getBoundingClientRect();
    setSelection({
      start,
      end,
      top: text.bottom - box.top + 4,
      left: Math.max(8, Math.min(text.right - box.left - BUTTON_WIDTH, box.width - BUTTON_WIDTH)),
    });
  }, [ref, lines]);

  // Cleared elsewhere, it takes its button with it.
  const shown = selection !== null;
  useEffect(() => {
    if (!shown) return;
    const onChange = () => {
      if (window.getSelection()?.isCollapsed !== false) setSelection(null);
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, [shown]);

  const clear = useCallback(() => {
    setSelection(null);
    window.getSelection()?.removeAllRanges();
  }, []);

  return { selection, read, clear };
}
