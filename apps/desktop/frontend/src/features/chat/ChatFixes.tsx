import { memo, useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  LogIn,
  Plug,
  RotateCw,
  SquareTerminal,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatFix } from "./types";

function fixLook(fix: ChatFix): { label: string; Icon: LucideIcon } {
  const name = fix.label || fix.server || "";
  switch (fix.kind) {
    case "sign-in":
      return { label: "Sign in", Icon: LogIn };
    case "reconnect":
      return { label: name ? `Reconnect ${name}` : "Reconnect", Icon: Plug };
    case "authenticate":
      return { label: name ? `Sign in to ${name}` : "Sign in", Icon: LogIn };
    case "logs":
      return { label: "Show logs", Icon: FileText };
    case "run":
      return { label: fix.label || "Run", Icon: SquareTerminal };
    case "install":
      return { label: fix.label || "Install", Icon: Download };
    case "open":
      return { label: fix.label || "Open", Icon: ExternalLink };
    case "retry":
      return { label: fix.label || "Retry", Icon: RotateCw };
    default:
      return { label: fix.label || fix.kind, Icon: SquareTerminal };
  }
}

const fixKey = (fix: ChatFix) => `${fix.kind}:${fix.server || fix.label || fix.command || fix.url || ""}`;

/** What the user can do about a failure, as small buttons under what reports it. */
export const ChatFixes = memo(function ChatFixes({
  fixes,
  onFix,
  canRetry = false,
  disabled,
  className,
}: {
  fixes: ChatFix[];
  /** Does the fix; resolves true once it went through. */
  onFix: (fix: ChatFix) => Promise<boolean>;
  /** Retry only makes sense on the turn that just failed. */
  canRetry?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  const shown = fixes.filter((fix) => fix.kind !== "retry" || canRetry);
  if (shown.length === 0) return null;

  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {shown.map((fix) => {
        const key = fixKey(fix);
        const { label, Icon } = fixLook(fix);
        const ShownIcon = busy === key ? Loader2 : done.has(key) ? Check : Icon;
        return (
          <button
            key={key}
            type="button"
            disabled={disabled || busy !== null}
            onClick={() => {
              setBusy(key);
              void onFix(fix)
                .then((ok) => {
                  if (ok) setDone((cur) => new Set(cur).add(key));
                })
                .catch(() => undefined)
                .finally(() => setBusy(null));
            }}
            className="focus-ring inline-flex items-center gap-1.5 rounded-md border border-border/70 px-2 py-1 text-xs text-foreground transition-colors enabled:hover:bg-hover enabled:hover:text-accent-foreground disabled:opacity-60"
          >
            <ShownIcon className={cn("size-3.5", busy === key && "animate-spin")} />
            {label}
          </button>
        );
      })}
    </div>
  );
});
