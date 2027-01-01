import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";

/** Over a block of code: its language, and copying it. */
export function CodeHead({ lang, code, className }: { lang: string; code: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };
  return (
    <div
      className={cn(
        "flex select-none items-center justify-between border-b border-border/50 px-3 py-1 text-meta text-muted-foreground",
        className
      )}
    >
      <span className="font-mono">{lang || "code"}</span>
      <button
        type="button"
        onClick={copy}
        className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-meta text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
      >
        {copied ? <Check className="size-3 text-status-success" /> : <Copy className="size-3" />}
        <span>{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
