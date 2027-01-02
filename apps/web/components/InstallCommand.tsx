"use client";

import { useEffect, useState } from "react";
import { trackCTA } from "@/lib/analytics";
import { cn } from "@/lib/cn";
import { INSTALL_COMMAND, INSTALL_COMMAND_WINDOWS } from "@/lib/site";

const COPIED_MS = 2000;

type Platform = "unix" | "windows";

const COMMANDS: Record<Platform, { tab: string; hint: string; command: string }> = {
  unix: {
    tab: "macOS & Linux",
    hint: "Detects macOS (Apple Silicon) and Linux (x86_64, arm64) automatically:",
    command: INSTALL_COMMAND,
  },
  windows: {
    tab: "Windows",
    hint: "Run in PowerShell (detects x64 and ARM64 automatically):",
    command: INSTALL_COMMAND_WINDOWS,
  },
};

/** Platform-aware install command switcher for macOS, Linux, and Windows. */
export function InstallCommand({
  className,
  label,
}: {
  className?: string;
  label?: string;
}) {
  const [platform, setPlatform] = useState<Platform>("unix");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (typeof navigator !== "undefined" && /windows/i.test(navigator.userAgent)) {
      setPlatform("windows");
    }
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const active = COMMANDS[platform];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(active.command);
      setCopied(true);
      trackCTA("install_command_copy", { platform });
    } catch {
      // No clipboard access: the command selects whole on a click.
    }
  };

  return (
    <div className={cn("text-left", className)}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-muted-foreground">{label ?? active.hint}</p>
        <div
          role="tablist"
          aria-label="Install platform"
          className="inline-flex rounded-lg border border-white/10 bg-black/30 p-0.5 text-[11.5px]"
        >
          {(["unix", "windows"] as const).map((key) => {
            const selected = platform === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setPlatform(key);
                  setCopied(false);
                }}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition",
                  selected
                    ? "bg-white/12 text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {COMMANDS[key].tab}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 py-1.5 pl-3.5 pr-1.5">
        <code className="min-w-0 flex-1 select-all overflow-x-auto whitespace-nowrap font-mono text-[12.5px] text-foreground/90">
          {active.command}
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
