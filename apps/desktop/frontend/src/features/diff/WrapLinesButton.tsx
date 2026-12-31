import { WrapText } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { wrapDiffLines } from "./diffPrefs";

/** Wraps long lines, or lets them run past the edge: one choice for the review and pull requests. */
export function WrapLinesButton() {
  const on = wrapDiffLines.useValue();
  return (
    <IconButton size="md" label="Wrap long lines" aria-pressed={on} active={on} onClick={wrapDiffLines.toggle}>
      <WrapText />
    </IconButton>
  );
}
