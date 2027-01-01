import { AnimatePresence } from "motion/react";
import { AddMachineDialog } from "./AddMachineDialog";
import { closeMachineDialog, useMachineDialog } from "./machineDialogs";
import { MachineFolderDialog } from "./MachineFolderDialog";

/** Mounted once, in the main window. */
export function MachineDialogsHost() {
  const dialog = useMachineDialog();
  return (
    <AnimatePresence mode="wait">
      {dialog?.kind === "add" ? <AddMachineDialog key="add" onClose={closeMachineDialog} /> : null}
      {dialog?.kind === "folder" ? (
        <MachineFolderDialog
          key="folder"
          machineId={dialog.machineId}
          onAdded={dialog.onAdded}
          onClose={closeMachineDialog}
        />
      ) : null}
    </AnimatePresence>
  );
}
