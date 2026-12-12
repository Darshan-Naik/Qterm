import { CreateWorktreeDialog } from "./CreateWorktreeDialog";

/** @deprecated Prefer CreateWorktreeDialog; kept as a stable import name. */
export function GitWorktreePicker(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  path: string;
}) {
  return <CreateWorktreeDialog {...props} />;
}
