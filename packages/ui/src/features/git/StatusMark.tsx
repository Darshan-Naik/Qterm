import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { gitStatusLook } from "./types";

/** What happened to a file, at the end of its row; a spinner in its place while something is being done to it. */
export function StatusMark({ letter, spinning = false }: { letter: string; spinning?: boolean }) {
  const { word, tone } = gitStatusLook(letter);
  if (spinning) return <Loader2 size={14} className="w-4 shrink-0 animate-spin text-muted-foreground" />;
  return (
    <span title={word} aria-label={word} className={cn("w-4 shrink-0 text-center font-mono text-micro font-semibold", tone)}>
      {letter}
    </span>
  );
}
