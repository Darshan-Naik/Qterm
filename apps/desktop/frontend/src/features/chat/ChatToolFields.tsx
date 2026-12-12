import { cn } from "@/lib/utils";
import type { ToolField } from "./toolInput";

/** A call's arguments as a short list; long or multi-line values get a block of their own. */
export function ChatToolFields({ fields }: { fields: ToolField[] }) {
  return (
    <dl className="flex flex-col gap-1 px-3 py-1 text-[11.5px] leading-[1.5]">
      {fields.map((f) => (
        <div key={f.key} className={cn("flex gap-2", f.block && "flex-col gap-0.5")}>
          <dt className="shrink-0 text-muted-foreground">{f.label}</dt>
          <dd
            className={cn(
              "min-w-0 whitespace-pre-wrap break-words",
              f.mono && "font-mono text-[11px]",
              f.block && "max-h-60 overflow-auto rounded border border-border/50 px-2 py-1"
            )}
          >
            {f.text}
          </dd>
        </div>
      ))}
    </dl>
  );
}
