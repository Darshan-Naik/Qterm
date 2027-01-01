import type { ComponentProps, Ref } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** A search box in Settings. Escape clears it first; an empty one leaves Escape to the page. */
export function SettingsSearchField({
  ref,
  value,
  onChange,
  placeholder,
  className,
  onKeyDown,
  ...props
}: {
  ref?: Ref<HTMLInputElement>;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
} & Pick<ComponentProps<"input">, "onKeyDown">) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.preventDefault();
            e.stopPropagation();
            onChange("");
            return;
          }
          onKeyDown?.(e);
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        data-keep-escape={value ? "" : undefined}
        className="h-8 pl-8 pr-8 text-sm"
        {...props}
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground focus-ring"
        >
          <X className="size-3" />
        </button>
      ) : null}
    </div>
  );
}
