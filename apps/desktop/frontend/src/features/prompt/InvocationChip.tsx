import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  INVOCATION_LOOK,
  InvocationChipFace,
  invocationChipClass,
  type InvocationChipProps,
} from "./InvocationChipFace";

/** A skill, command or MCP server a message calls. One with a description opens it. */
export function InvocationChip(props: InvocationChipProps) {
  const { kind, label, description, onRemove } = props;
  if (!description || onRemove) return <InvocationChipFace {...props} />;
  const { Icon, name, icon } = INVOCATION_LOOK[kind];
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        title={`${name}: ${label}`}
        className={cn(
          invocationChipClass(props),
          "cursor-pointer transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-ring"
        )}
      >
        <Icon className="size-3 shrink-0" aria-hidden />
        <span className="truncate">{label}</span>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-72 p-3">
        <div className="flex items-center gap-1.5">
          <Icon className={cn("size-3.5 shrink-0", icon)} />
          <span className="truncate text-xs font-semibold text-foreground">{label}</span>
          <span className="ml-auto shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            {name}
          </span>
        </div>
        <p className="mt-1.5 max-h-48 overflow-y-auto text-[11.5px] leading-relaxed text-muted-foreground">
          {description}
        </p>
      </PopoverContent>
    </Popover>
  );
}
