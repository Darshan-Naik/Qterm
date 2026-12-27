import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentInstall } from "@/lib/agentInstalls";
import type { AgentCLI } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { onboardingAgentState } from "./agentState";

type OnboardingAgentRowProps = {
  cli: AgentCLI;
  install: AgentInstall | undefined;
  picked: boolean;
  /** Connecting, or its installer or sign-in is running below. */
  busy: boolean;
  onPick: () => void;
  onConnect: () => void;
  onInstall: () => void;
  onSignIn: () => void;
};

/** One agent: picked with a click once it is here, or what gets it here. */
export function OnboardingAgentRow({
  cli,
  install,
  picked,
  busy,
  onPick,
  onConnect,
  onInstall,
  onSignIn,
}: OnboardingAgentRowProps) {
  const { state, detail } = onboardingAgentState(cli, install);
  const command = install?.command || cli.installCommand;
  const here = state !== "missing";

  const copy = () => {
    if (!command) return;
    void navigator.clipboard.writeText(command).then(
      () => toast.success("Install command copied"),
      () => toast.error("Could not copy")
    );
  };

  const action =
    state === "missing" && install?.command
      ? { label: busy ? "Installing…" : "Install", run: onInstall, title: install.command }
      : state === "missing" && command
        ? { label: "Copy", run: copy, title: command }
        : state === "signed-out"
          ? { label: busy ? "Signing in…" : "Sign in", run: onSignIn, title: undefined }
          : state === "connect"
            ? { label: busy ? "Connecting…" : "Connect", run: onConnect, title: undefined }
            : null;

  return (
    <div className={cn("flex items-center gap-2 pr-3 transition-colors", picked ? "bg-primary/[0.07]" : here && "hover:bg-accent/40")}>
      <button
        type="button"
        role="radio"
        aria-checked={picked}
        disabled={!here}
        onClick={onPick}
        className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <AgentIcon agent={cli.id} className="size-5 rounded-[4px]" />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-medium">{cli.name}</span>
            {state === "ready" ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-status-success">
                <span className="size-1.5 rounded-full bg-status-success" />
                {detail}
              </span>
            ) : (
              <span className="shrink-0 text-[11px] text-muted-foreground">{detail}</span>
            )}
          </span>
          {state === "missing" && command ? (
            <code className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground" title={command}>
              {command}
            </code>
          ) : null}
        </span>
        {picked ? <Check className="size-4 shrink-0 text-primary" /> : null}
      </button>
      {action ? (
        <Button
          size="sm"
          variant="secondary"
          className="h-8 shrink-0 gap-1.5 rounded-lg text-[12.5px]"
          disabled={busy}
          title={action.title}
          onClick={action.run}
        >
          {action.label === "Copy" ? <Copy className="size-3.5" /> : null}
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}
