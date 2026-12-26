import Link from "next/link";
import { HERO_PROVIDERS, PROVIDER_COUNT } from "@/lib/providers";
import { ProviderMark } from "./ProviderMark";

export function AgentStrip() {
  const remaining = PROVIDER_COUNT - HERO_PROVIDERS.length;

  return (
    <div className="mt-8 flex flex-wrap items-center gap-2" aria-label="Supported coding agents">
      <span className="mr-1 text-[12px] text-muted-foreground/80">Works with</span>
      {HERO_PROVIDERS.map((agent) => (
        <Link
          key={agent.id}
          href="#providers"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/8 bg-white/[0.03] px-2.5 py-1 text-[12px] text-foreground/85 transition-colors hover:border-white/18 hover:bg-white/[0.06]"
        >
          <ProviderMark provider={agent} size={14} />
          {agent.name}
        </Link>
      ))}
      <Link
        href="#providers"
        className="inline-flex items-center gap-1 rounded-full border border-white/14 bg-white/[0.06] px-2.5 py-1 text-[12px] font-medium text-foreground transition-colors hover:border-white/24 hover:bg-white/[0.1]"
      >
        +{remaining} more
      </Link>
    </div>
  );
}
