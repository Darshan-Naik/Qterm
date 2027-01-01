import { useEffect, useState } from "react";
import { AnimatePresence } from "motion/react";
import { askedTools, forgetAskedTools } from "../openAgentTools";
import { ProviderDefaults } from "../providers/ProviderDefaults";
import { ProvidersPanel } from "../providers/ProvidersPanel";
import type { AgentToolsTab } from "../ui/agentToolsModel";
import { AgentToolsPanel } from "../ui/AgentToolsPanel";

/** Settings › Providers: the agents here, their shared defaults, and the ones to add. */
export function AgentPage() {
  const [toolsFor, setToolsFor] = useState<string | null>(askedTools);
  const [tab, setTab] = useState<AgentToolsTab | null>(() => (askedTools() ? "mcp" : null));
  useEffect(forgetAskedTools, []);

  return (
    <>
      <ProviderDefaults />
      <ProvidersPanel onOpenTools={setToolsFor} />
      <AnimatePresence>
        {toolsFor ? (
          <AgentToolsPanel
            cliID={toolsFor}
            open
            startTab={tab}
            onPick={setToolsFor}
            onOpenChange={(open) => {
              if (open) return;
              setToolsFor(null);
              setTab(null);
            }}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
