import { DiskNotice, type DiskNoticeAction } from "@/components/ui/disk-notice";
import type { DiskState } from "@/lib/textDocument";

const WORDS = {
  changed: "Changed on disk",
  missing: "Deleted or moved on disk",
  unreadable: "Can’t be read any more",
} as const;

/** Over text being edited, when what it was made from is no longer there. */
export function DocumentNotice({
  disk,
  onKeepMine,
  onUseTheirs,
  onCompare,
  comparing,
  onSave,
  onDiscard,
  boxed,
  inApp = false,
}: {
  disk: DiskState;
  onKeepMine: () => void;
  onUseTheirs: () => void;
  /** Left out where there is no room to compare in. */
  onCompare?: () => void;
  comparing?: boolean;
  onSave?: () => void;
  onDiscard?: () => void;
  /** Stands alone in a form rather than under a toolbar. */
  boxed?: boolean;
  /** For text that isn't a file to the user. */
  inApp?: boolean;
}) {
  if (disk.kind === "same") return null;
  const actions: DiskNoticeAction[] = [];
  if (disk.kind === "changed") {
    if (onCompare && disk.text !== null) actions.push({ label: "Compare", onClick: onCompare, pressed: comparing });
    actions.push({ label: "Keep mine", onClick: onKeepMine }, { label: "Use theirs", onClick: onUseTheirs });
  } else {
    if (onSave) actions.push({ label: "Save", onClick: onSave });
    if (onDiscard) actions.push({ label: "Discard", onClick: onDiscard });
  }
  return (
    <DiskNotice boxed={boxed} detail={disk.kind === "unreadable" ? disk.error : undefined} actions={actions}>
      {inApp && disk.kind === "changed" ? "Changed meanwhile" : WORDS[disk.kind]}
    </DiskNotice>
  );
}
