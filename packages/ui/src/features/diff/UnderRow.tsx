import type { ReactNode } from "react";

/** What lies under a diff's row (a note, a conversation): as wide as the view, and still while the code scrolls sideways. */
export function UnderRow({ children }: { children: ReactNode }) {
  return <div className="sticky left-0 w-full max-w-[100cqw] font-sans">{children}</div>;
}
