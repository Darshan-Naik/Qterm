import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { formatArgs, parseArgs } from "@/features/mcp/serverText";
import type { McpServerType, ServerConfig } from "@/features/mcp/types";
import { ClientFields } from "./ClientFields";
import { KeyValueFields } from "./KeyValueFields";

const TYPES = [
  { value: "stdio", label: "Command", hint: "A program on this computer" },
  { value: "http", label: "HTTP", hint: "An address" },
  { value: "sse", label: "SSE", hint: "An address of the older kind" },
] as const;

const LABEL = "block text-xs font-medium text-muted-foreground";

export type ServerDraft = { name: string; config: ServerConfig };

type ServerFieldsProps = {
  /** Its arguments and keys are read once: give another server another `key`. */
  value: ServerDraft;
  onChange: (next: ServerDraft) => void;
  /** Names of variables and headers whose values the app has. */
  saved?: readonly string[];
  required?: readonly string[];
  autoFocus?: boolean;
};

/** Everything there is to say of a server: its name, and how it is started or reached. */
export function ServerFields({ value: { name, config }, onChange, saved, required, autoFocus }: ServerFieldsProps) {
  const [args, setArgs] = useState(() => formatArgs(config.args));
  const set = (part: Partial<ServerConfig>) => onChange({ name, config: { ...config, ...part } });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-x-4 gap-y-4">
        <label className="block min-w-48 flex-1 space-y-1.5">
          <span className={LABEL}>Name</span>
          <Input
            value={name}
            onChange={(e) => onChange({ name: e.target.value, config })}
            placeholder="github"
            autoComplete="off"
            spellCheck={false}
            autoFocus={autoFocus}
          />
        </label>
        <div className="space-y-1.5">
          <span className={LABEL}>Type</span>
          <Segmented<McpServerType> label="Type" size="md" value={config.type} options={TYPES} onChange={(type) => set({ type })} />
        </div>
      </div>
      {config.type === "stdio" ? (
        <>
          <label className="block space-y-1.5">
            <span className={LABEL}>Command</span>
            <Input
              value={config.command ?? ""}
              onChange={(e) => set({ command: e.target.value })}
              placeholder="npx"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </label>
          <label className="block space-y-1.5">
            <span className={LABEL}>Arguments</span>
            <Input
              value={args}
              onChange={(e) => {
                setArgs(e.target.value);
                set({ args: parseArgs(e.target.value) });
              }}
              placeholder="-y @scope/package"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </label>
          <KeyValueFields
            key="env"
            label="Environment"
            one="variable"
            namePlaceholder="API_KEY"
            initial={config.env ?? {}}
            saved={saved}
            required={required}
            onChange={(env) => set({ env })}
          />
        </>
      ) : (
        <>
          <label className="block space-y-1.5">
            <span className={LABEL}>Address</span>
            <Input
              value={config.url ?? ""}
              onChange={(e) => set({ url: e.target.value })}
              placeholder="https://example.com/mcp"
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
            />
          </label>
          <KeyValueFields
            key="headers"
            label="Headers"
            one="header"
            namePlaceholder="Authorization"
            initial={config.headers ?? {}}
            saved={saved}
            required={required}
            onChange={(headers) => set({ headers })}
          />
          <ClientFields id={config.clientId ?? ""} secret={config.clientSecret ?? ""} onChange={set} />
        </>
      )}
    </div>
  );
}
