import { Copy } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { copyText } from "./copyText";
import { prettyText } from "./networkLog";

/** What a request sent, or what came back. */
export function RequestBody({ title, text }: { title: string; text: string }) {
  return (
    <section>
      <div className="mb-1 flex items-center justify-between">
        <h4 className="font-medium text-foreground">{title}</h4>
        <IconButton label={`Copy ${title === "Sent" ? "what was sent" : "the response"}`} onClick={() => copyText(text, title)}>
          <Copy />
        </IconButton>
      </div>
      <pre className="max-h-72 select-text overflow-auto whitespace-pre-wrap break-words rounded-md border border-border/60 bg-background p-2 font-mono text-meta text-foreground">
        {prettyText(text)}
      </pre>
    </section>
  );
}
