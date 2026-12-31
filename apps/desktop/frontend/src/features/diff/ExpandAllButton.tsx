import { ChevronsDownUp, ChevronsUpDown } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";

/** Folds every file of a diff while any is open, else opens them all. */
export function ExpandAllButton({ anyExpanded, onExpandAll }: { anyExpanded: boolean; onExpandAll: (on: boolean) => void }) {
  return (
    <IconButton size="md" label={anyExpanded ? "Collapse all" : "Expand all"} onClick={() => onExpandAll(!anyExpanded)}>
      {anyExpanded ? <ChevronsDownUp /> : <ChevronsUpDown />}
    </IconButton>
  );
}
