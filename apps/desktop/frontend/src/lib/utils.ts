import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The sizes and shadows globals.css adds to Tailwind's own. Unnamed here, they
// would be taken for colours, and `cn` would drop one of `text-meta` and
// `text-foreground` as a repeat of the other.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["tiny", "micro", "meta", "read"],
      shadow: ["menu", "dialog"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
