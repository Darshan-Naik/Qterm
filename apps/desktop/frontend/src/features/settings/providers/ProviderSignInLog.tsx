import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { focusSession } from "@/lib/sessions";
import type { ProviderSignInRun } from "./useProviderActions";

type ProviderSignInLogProps = {
  run: ProviderSignInRun;
  name: string;
};

export function ProviderSignInLog({ run, name }: ProviderSignInLogProps) {
  return (
    <div className="mt-3 rounded-lg border border-border/70 bg-background/60 p-2.5">
      <div className="mb-1.5 flex items-center gap-2 text-[11.5px] text-muted-foreground">
        {run.done ? <span>{run.code ? `Sign-in exited with code ${run.code}` : "Sign-in finished"}</span> : <>
          <Loader2 className="size-3 animate-spin" />
          <span>Signing in to {name}</span>
        </>}
        {run.sessionId ? (
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto h-6 gap-1 px-1.5 text-[11px]"
            onClick={() => void focusSession(run.sessionId)}
          >
            <ExternalLink className="size-3" />
            Open terminal
          </Button>
        ) : null}
      </div>
      <pre className="max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-md bg-black/20 px-2 py-1.5 font-mono text-[10.5px] leading-relaxed text-muted-foreground">
        {run.output || "Waiting for sign-in output…"}
      </pre>
    </div>
  );
}
