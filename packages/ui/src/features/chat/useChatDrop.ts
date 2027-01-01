import { useCallback, useEffect, useRef, useState, type DragEvent, type RefObject } from "react";
import { TREE_MOVE_MIME, readTreeMove, treeMovePath } from "@/features/files/fileTreeDnd";
import { isSessionDrag, isSessionDragActive } from "@/lib/sessionDrag";
import { uiStore } from "@/store/ui";
import type { ChatComposerHandle } from "./ChatComposer";
import { readDroppedText } from "./droppedText";

type Dragged = DragEvent<HTMLElement>;

const holdsFiles = ({ dataTransfer: { types } }: Dragged) =>
  types.includes(TREE_MOVE_MIME) || types.includes("Files") || types.includes("text/uri-list");

/** A session on its way to a pane is the panes' to take. */
const holdsText = (e: Dragged) =>
  e.dataTransfer.types.includes("text/plain") && !isSessionDragActive() && !isSessionDrag(e);

/**
 * The whole conversation takes what is dropped on it, for the message: files are
 * attached, anything else is added to the text. `dragging` is while files are over it.
 */
export function useChatDrop(composerRef: RefObject<ChatComposerHandle | null>, disabled: boolean) {
  // Counts the enters and leaves of the elements inside as the pointer crosses them.
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const end = useCallback(() => {
    depth.current = 0;
    setDragging(false);
  }, []);
  // A drag that ends outside the window needn't say it left.
  useEffect(() => {
    if (!dragging) return;
    window.addEventListener("blur", end);
    return () => window.removeEventListener("blur", end);
  }, [dragging, end]);

  const onDragEnter = (e: Dragged) => {
    if (disabled || !holdsFiles(e)) return;
    e.preventDefault();
    depth.current += 1;
    setDragging(true);
  };
  const onDragOver = (e: Dragged) => {
    if (disabled || (!holdsFiles(e) && !holdsText(e))) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = (e: Dragged) => {
    if (depth.current <= 0) return;
    e.preventDefault();
    depth.current -= 1;
    if (depth.current === 0) setDragging(false);
  };
  const onDrop = (e: Dragged) => {
    end();
    const box = composerRef.current;
    if (disabled || !box) return;
    const take = (add: () => void) => {
      e.preventDefault();
      e.stopPropagation();
      add();
      box.focus();
    };
    const moved = readTreeMove(e);
    if (moved) return take(() => box.attachPaths([treeMovePath(moved, uiStore.get().projects)]));
    const files = [...e.dataTransfer.files];
    if (files.length > 0) return take(() => box.dropFiles(files));
    if (!holdsFiles(e) && !holdsText(e)) return;
    const dropped = readDroppedText(e.dataTransfer.getData("text/uri-list"), e.dataTransfer.getData("text/plain"));
    if (!dropped) return;
    if ("paths" in dropped) return take(() => box.attachPaths(dropped.paths));
    // On the box itself the text lands where it was let go, by itself.
    if (e.target instanceof Element && e.target.closest("[data-prompt-input]")) return;
    take(() => box.insertText(dropped.text));
  };

  return { dragging, handlers: { onDragEnter, onDragOver, onDragLeave, onDrop } };
}
