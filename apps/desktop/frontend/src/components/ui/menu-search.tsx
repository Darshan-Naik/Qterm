import type { KeyboardEvent, ReactNode, Ref } from "react";
import { Search } from "lucide-react";
import { keepKeysInField } from "@/lib/menuField";

const itemsOf = (el: HTMLElement) =>
  el.closest('[role="menu"]')?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([data-disabled])');

/**
 * The search at the top of a menu: a flush row over a hairline. Typing stays in
 * it, down goes to the list, Enter picks the first of it, Escape shuts the menu.
 */
export function DropdownMenuSearch({
  value,
  onChange,
  placeholder = "Search…",
  label = placeholder,
  autoFocus = true,
  inputRef,
  onKeyDown,
  action,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  /** Seen first; what it prevents is left alone. */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  /** A control at the end of the row. */
  action?: ReactNode;
}) {
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      itemsOf(event.currentTarget)?.[0]?.focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      itemsOf(event.currentTarget)?.[0]?.click();
    }
  };

  return (
    <div
      // Flush to the menu's edges; stays pinned above the scrollable list without sticky (WebKit clips sticky under zoom).
      className="relative z-10 -mx-1 -mt-1 mb-1 flex shrink-0 items-center gap-1.5 border-b border-border/60 bg-popover px-2.5 py-1.5"
      onKeyDown={keepKeysInField}
    >
      <Search className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={keys}
        placeholder={placeholder}
        aria-label={label}
        className="h-5 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground/70"
      />
      {action}
    </div>
  );
}
