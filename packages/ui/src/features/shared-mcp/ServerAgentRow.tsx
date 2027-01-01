import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { SettingRow } from "@/features/settings/ui/SettingRow";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { ServerAgent } from "./sharedServers";

/** Whether one agent gets a server. */
export function ServerAgentRow({ agent, on, onChange }: { agent: ServerAgent; on: boolean; onChange: (on: boolean) => void }) {
  const id = useId();
  return (
    <SettingRow
      title={
        <span className="flex items-center gap-2.5">
          <AgentIcon agent={agent.adapterId} className="size-4" />
          {agent.name}
        </span>
      }
      description={agent.terminal ? undefined : <span className="ml-6.5 block">In chats only</span>}
      htmlFor={id}
      control={<Switch id={id} checked={on} onCheckedChange={onChange} aria-label={`Give it to ${agent.name}`} />}
    />
  );
}
