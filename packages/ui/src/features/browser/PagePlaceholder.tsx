import type { ComponentProps } from "react";
import { EmptyState } from "@/components/ui/empty-state";

/** In place of a page that is shown somewhere else, or not at all. */
export function PagePlaceholder(props: ComponentProps<typeof EmptyState>) {
  return (
    <div className="absolute inset-0 overflow-y-auto bg-panel">
      <EmptyState {...props} />
    </div>
  );
}
