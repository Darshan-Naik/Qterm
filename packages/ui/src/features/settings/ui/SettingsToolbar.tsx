import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SettingsSearchField } from "./SettingsSearchField";

/** The row at the top of a page: its search, then its filters, then its actions, all one height. */
export function SettingsToolbar({
  search,
  children,
  className,
}: {
  search?: { value: string; onChange: (value: string) => void; placeholder: string };
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} data-settings-toolbar="">
      {search ? <SettingsSearchField {...search} className="min-w-48 flex-1" /> : null}
      {children}
    </div>
  );
}
