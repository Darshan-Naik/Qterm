import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { InstallAgentCLI } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { SettingCard } from "@/features/settings/ui/SettingCard";
import { rescanAgents, useAgentCatalog } from "@/hooks/useAgentAdapters";
import { errorMessage } from "@/lib/errorMessage";
import { invalidateAgentCLIs } from "@/queries";
import { OnboardingAgentRow } from "./OnboardingAgentRow";

export function OnboardingAgents() {
  // Looks again on focus: an agent installed or signed in to meanwhile shows up.
  const { clis: all, installs } = useAgentCatalog();
  // The ones here and the ones to start with; the rest wait in Settings.
  const clis = (all ?? []).filter((c) => c.id !== "plain" && (c.available || c.installed || c.essential));
  const [busyIds, setBusyIds] = useState<Set<string>>(() => new Set());
  const [refreshing, setRefreshing] = useState(false);

  const connect = async (id: string) => {
    setBusyIds((prev) => new Set(prev).add(id));
    try {
      await InstallAgentCLI(id);
      invalidateAgentCLIs();
    } catch (e: unknown) {
      toast.error(errorMessage(e, "Connect failed"));
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await rescanAgents();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="w-full">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Connect an agent</h1>
          <p className="mt-1.5 mb-6 text-[13px] leading-relaxed text-muted-foreground">
            Connecting shows live status. You can do it later in Settings.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="mt-1 h-8 gap-1.5 text-[12px] text-muted-foreground"
          disabled={refreshing}
          onClick={() => void refresh()}
        >
          <RefreshCw className={refreshing ? "size-3.5 animate-spin" : "size-3.5"} />
          Refresh
        </Button>
      </div>
      <SettingCard>
        {clis.map((cli) => (
          <OnboardingAgentRow
            key={cli.id}
            cli={cli}
            install={installs?.find((i) => i.adapterId === cli.id)}
            busy={busyIds.has(cli.id)}
            onConnect={(id) => void connect(id)}
          />
        ))}
        {clis.length === 0 ? (
          <div className="px-3 py-5 text-[12.5px] text-muted-foreground">
            {all ? "No agents found." : "Looking for agents…"}
          </div>
        ) : null}
      </SettingCard>
    </div>
  );
}
