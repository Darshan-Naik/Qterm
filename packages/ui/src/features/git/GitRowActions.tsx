import type { ReactNode } from "react";
import { Minus, Plus, Undo2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { RowActions } from "./RowActions";

/** What can be done to a changed file, or to all in a folder: stage or unstage, and discard. */
export function GitRowActions({
  action,
  disabled,
  subject,
  onToggle,
  onDiscard,
  children,
}: {
  action: "stage" | "unstage";
  disabled: boolean;
  /** "file" or "folder", for the tooltips. */
  subject: "file" | "folder";
  onToggle: () => void;
  onDiscard: () => void;
  /** Others, before these. */
  children?: ReactNode;
}) {
  return (
    <RowActions>
      {children}
      <IconButton label={`Discard ${subject}`} tone="danger" disabled={disabled} onClick={onDiscard}>
        <Undo2 />
      </IconButton>
      <IconButton label={`${action === "stage" ? "Stage" : "Unstage"} ${subject}`} disabled={disabled} onClick={onToggle}>
        {action === "stage" ? <Plus /> : <Minus />}
      </IconButton>
    </RowActions>
  );
}
