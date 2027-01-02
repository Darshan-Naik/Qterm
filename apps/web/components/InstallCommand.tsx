"use client";

import { useEffect, useState } from "react";
import { trackCTA } from "@/lib/analytics";
import { cn } from "@/lib/cn";
import { INSTALL_COMMAND } from "@/lib/site";

const COPIED_MS = 2000;

/** The one command that detects your platform (macOS or Linux) and installs Qterm. */
export function InstallCommand({
  className,
  label = "Install on macOS (Apple Silicon) or Linux (x86_64, arm64):",
}: {
  className?: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(INSTALL_COMMAND);
      setCopied(true);
      trackCTA("install_command_copy");
    } catch {
      // No clipboard access: the command selects whole on a click.
    }
  };

  return (
    <div className={cn("text-left", className)}>
      <p className="mb-2 text-[12.5px] text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 py-1.5 pl-3.5 pr-1.5">
        <code className="min-w-0 flex-1 select-all overflow-x-auto whitespace-nowrap font-mono text-[12.5px] text-foreground/90">
          {INSTALL_COMMAND}
        </code>
        <button
          type="button"
          onClick={() => void copy()}
          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-white/12 bg-white/4 px-3 text-[12.5px] font-medium text-foreground transition hover:border-white/20 hover:bg-white/8"
        >
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
    </div>
  );
}
