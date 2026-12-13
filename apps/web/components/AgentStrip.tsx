import Image from "next/image";
import { SUPPORTED_AGENTS } from "@/lib/site";

export function AgentStrip() {
  return (
    <div className="mt-8 flex flex-wrap items-center gap-2" aria-label="Supported coding agents">
      <span className="mr-1 text-[12px] text-muted-foreground/80">Works with</span>
      {SUPPORTED_AGENTS.map((agent) => (
        <span
          key={agent.id}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/8 bg-white/[0.03] px-2.5 py-1 text-[12px] text-foreground/85 transition-colors hover:border-white/16 hover:bg-white/[0.06]"
        >
          <Image
            src={agent.icon}
            alt=""
            width={14}
            height={14}
            className="size-3.5 rounded-[3px] object-contain opacity-90"
          />
          {agent.name}
        </span>
      ))}
    </div>
  );
}
