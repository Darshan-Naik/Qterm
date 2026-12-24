import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { BrowserGetNetworkRequest } from "../../../wailsjs/go/main/App";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { copyText } from "./copyText";
import {
  formatDuration,
  formatSize,
  isFailedRequest,
  prettyText,
  type NetworkDetail,
  type NetworkEntry,
} from "./networkLog";

const SECTION = "text-[10px] font-medium uppercase tracking-wide text-muted-foreground";

function Fact({ label, value, failed }: { label: string; value: string; failed?: boolean }) {
  if (!value) return null;
  return (
    <span>
      {label}{" "}
      <span className={cn("font-mono tabular-nums text-foreground", failed && "text-destructive")}>
        {value}
      </span>
    </span>
  );
}

function TextSection({ title, text }: { title: string; text?: string }) {
  if (!text) return null;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <span className={SECTION}>{title}</span>
        <button
          type="button"
          onClick={() => copyText(text, title)}
          className="cursor-pointer text-[10px] text-muted-foreground hover:text-foreground"
        >
          Copy
        </button>
      </div>
      <pre className="max-h-36 select-text overflow-auto whitespace-pre-wrap break-all rounded border border-border/50 bg-background p-1.5 font-mono text-[10.5px]">
        {prettyText(text)}
      </pre>
    </div>
  );
}

function HeaderSection({ title, headers }: { title: string; headers?: Record<string, string | undefined> | null }) {
  const names = Object.keys(headers ?? {});
  if (names.length === 0) return null;
  return (
    <div className="space-y-1">
      <div className={SECTION}>{title}</div>
      <dl className="grid grid-cols-[minmax(6.5rem,auto)_1fr] gap-x-2 gap-y-0.5 font-mono text-[10.5px]">
        {names.map((name) => (
          <div key={name} className="contents">
            <dt className="truncate text-muted-foreground">{name}</dt>
            <dd className="min-w-0 select-text break-all text-foreground/90">{headers?.[name]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One request in full: its headers, what was sent and what came back. */
export function NetworkRequestDetails({ tabId, entry }: { tabId: string; entry: NetworkEntry }) {
  const [detail, setDetail] = useState<NetworkDetail | null>(null);

  // Asked again when a request that was waiting is answered.
  useEffect(() => {
    let alive = true;
    void BrowserGetNetworkRequest(tabId, entry.id).then(
      (d) => alive && setDetail(d),
      () => {}
    );
    return () => {
      alive = false;
    };
  }, [tabId, entry.id, entry.pending]);

  return (
    <div className="space-y-2 border-t border-border/40 bg-muted/20 px-3 py-2 text-[11px]">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 select-text break-all font-mono text-[10.5px] text-foreground">
          {entry.url}
        </span>
        <button
          type="button"
          onClick={() => copyText(entry.url, "URL")}
          aria-label="Copy URL"
          title="Copy URL"
          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <Copy className="size-3" />
        </button>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
        <Fact label="Method" value={entry.method} />
        <Fact
          label="Status"
          value={entry.pending ? "waiting" : entry.error || String(entry.status || "failed")}
          failed={isFailedRequest(entry)}
        />
        <Fact label="Type" value={entry.type.toLowerCase()} />
        <Fact label="Size" value={formatSize(entry.sizeBytes)} />
        <Fact label="Duration" value={formatDuration(entry.ms)} />
        <Fact label="At" value={entry.at ? formatTime(entry.at) : ""} />
      </div>
      {detail ? (
        <>
          <TextSection title="Payload" text={detail.postData} />
          <TextSection title="Response" text={detail.body} />
          {detail.bodyNote && !entry.pending ? (
            <p className="text-[10.5px] text-muted-foreground">{detail.bodyNote}</p>
          ) : null}
          <HeaderSection title="Response headers" headers={detail.responseHeaders} />
          <HeaderSection title="Request headers" headers={detail.requestHeaders} />
        </>
      ) : null}
    </div>
  );
}
