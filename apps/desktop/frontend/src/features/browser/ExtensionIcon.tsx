import { Puzzle } from "lucide-react";

export function ExtensionIcon({ src }: { src?: string }) {
  return src ? (
    <img src={src} alt="" className="size-6 shrink-0 rounded-md object-contain" />
  ) : (
    <div className="flex size-6 shrink-0 items-center justify-center rounded-md bg-muted">
      <Puzzle className="size-3.5 text-muted-foreground" />
    </div>
  );
}
