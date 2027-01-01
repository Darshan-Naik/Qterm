import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

const SAYS_SO_MS = 1_500;

/** The version, copied on a click: what a bug report asks for first. */
export function VersionButton({ version }: { version: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), SAYS_SO_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = () =>
    navigator.clipboard.writeText(version).then(
      () => setCopied(true),
      () => toast.error("Couldn't copy the version"),
    );
  const Mark = copied ? Check : Copy;
  return (
    <button
      type="button"
      title={copied ? "Copied" : "Copy version"}
      onClick={() => void copy()}
      className="inline-flex h-6 items-center gap-1.5 rounded-full border border-border/60 px-2.5 text-meta tabular-nums text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
    >
      Version {version}
      <Mark className="size-3" />
    </button>
  );
}
