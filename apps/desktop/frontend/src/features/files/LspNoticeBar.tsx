import { AlertCircle, Check, Copy, Info, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/icon-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { dismissLspNotice, type LspNotice } from "./lspNotices";

const TEXT_BUTTON =
  "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-meta font-medium text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring";

/** One quiet line when a language server can't run: what is wrong and what to do. It stays until put away. */
export function LspNoticeBar({ notice }: { notice: LspNotice }) {
  const [copied, setCopied] = useState(false);
  const Icon = notice.kind === "failed" ? AlertCircle : Info;
  const copy = () => {
    void navigator.clipboard?.writeText(notice.detail).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      () => toast.error("Could not copy"),
    );
  };
  return (
    <div
      role="status"
      className="flex shrink-0 items-center gap-2 border-b border-border/40 bg-muted/40 px-3 py-1 text-meta text-muted-foreground"
    >
      <Icon className={cn("size-3.5 shrink-0", notice.kind === "failed" && "text-status-waiting")} />
      <span className="min-w-0 flex-1 truncate" data-truncate-title={`${notice.message}. ${notice.action}`}>
        <span className="font-medium text-foreground/85">{notice.message}.</span> {notice.action}
      </span>
      {notice.detail ? (
        <Popover>
          <PopoverTrigger className={TEXT_BUTTON}>Details</PopoverTrigger>
          <PopoverContent align="end" className="w-80 max-w-[min(28rem,90vw)] overflow-y-auto overscroll-contain p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">{notice.message}</span>
              <button type="button" onClick={copy} className={TEXT_BUTTON}>
                {copied ? <Check className="size-3 text-status-success" /> : <Copy className="size-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="max-h-40 select-text overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/60 bg-background/70 p-2 font-mono text-meta text-muted-foreground">
              {notice.detail}
            </pre>
          </PopoverContent>
        </Popover>
      ) : null}
      <IconButton label="Dismiss" onClick={() => dismissLspNotice(notice)}>
        <X />
      </IconButton>
    </div>
  );
}
