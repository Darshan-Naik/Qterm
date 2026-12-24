import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { InstallAgentCLI } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { invalidateAgentCLIs, useAgentCLIs } from "@/queries";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import { OnboardingAgentRow } from "./OnboardingAgentRow";

export function OnboardingAgents() {
  const { data, isLoading, isFetching } = useAgentCLIs();
  // The ones here and the ones to start with; the rest wait in Settings.
  const clis = (data ?? []).filter((c) => c.available || c.installed || c.essential);
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());

  const connect = async (id: string) => {
    setBusyIds((prev) => new Set(prev).add(id));
    try {
      await InstallAgentCLI(id);
      invalidateAgentCLIs();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(String(err?.message || e || "Connect failed"));
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  return (
    <div className="w-full">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Connect an agent</h1>
          <p className="mt-1.5 mb-6 text-[13px] leading-relaxed text-muted-foreground">
            Link a CLI for live status and hooks. You can skip and connect later from Settings.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="mt-1 h-8 gap-1.5 text-[12px] text-muted-foreground"
          disabled={isFetching}
          onClick={() => invalidateAgentCLIs()}
        >
          <RefreshCw className={isFetching ? "size-3.5 animate-spin" : "size-3.5"} />
          Refresh
        </Button>
      </div>
      <SettingCard>
        {isLoading && clis.length === 0 ? (
          <div className="px-3 py-5 text-[12.5px] text-muted-foreground">Looking for agent CLIs…</div>
        ) : null}
        {clis.map((cli) => (
          <OnboardingAgentRow
            key={cli.id}
            cli={cli}
            busy={busyIds.has(cli.id)}
            onConnect={(id) => void connect(id)}
          />
        ))}
        {!isLoading && clis.length === 0 ? (
          <div className="px-3 py-5 text-[12.5px] text-muted-foreground">No agent CLIs registered.</div>
        ) : null}
      </SettingCard>
    </div>
  );
}
