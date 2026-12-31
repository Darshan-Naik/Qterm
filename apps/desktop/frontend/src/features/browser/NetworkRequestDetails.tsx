import { useEffect, useState } from "react";
import { BrowserGetNetworkRequest } from "../../../wailsjs/go/main/App";
import { formatClock } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatSize,
  isFailedRequest,
  type NetworkDetail,
  type NetworkEntry,
} from "./networkLog";
import { RequestBody } from "./RequestBody";
import { RequestHeaders } from "./RequestHeaders";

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

  const facts: [string, string][] = [
    ["Status", entry.pending ? "waiting" : entry.error || String(entry.status || "failed")],
    ["Type", entry.type.toLowerCase()],
    ["Size", formatSize(entry.sizeBytes)],
    ["Time", formatDuration(entry.ms)],
    ["At", entry.at ? formatClock(entry.at) : ""],
  ];
  return (
    <div className="flex min-h-0 flex-1 select-text flex-col gap-3 overflow-auto p-3 text-muted-foreground">
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {facts.map(([label, value]) =>
          value ? (
            <span key={label}>
              {label}{" "}
              <span
                className={cn(
                  "font-medium tabular-nums",
                  label === "Status" && isFailedRequest(entry) ? "text-status-error" : "text-foreground"
                )}
              >
                {value}
              </span>
            </span>
          ) : null
        )}
      </div>
      {detail ? (
        <>
          {detail.postData ? <RequestBody title="Sent" text={detail.postData} /> : null}
          {detail.body ? (
            <RequestBody title="Response" text={detail.body} />
          ) : detail.bodyNote && !entry.pending ? (
            <section>
              <h4 className="mb-1 font-medium text-foreground">Response</h4>
              <p>{detail.bodyNote}</p>
            </section>
          ) : null}
          <RequestHeaders title="Response headers" headers={detail.responseHeaders} />
          <RequestHeaders title="Request headers" headers={detail.requestHeaders} />
        </>
      ) : null}
    </div>
  );
}
