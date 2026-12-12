import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { SaveMcpServer } from "./api";
import type { McpScope, McpServerDraft, McpServerType, ServerConfig } from "./types";

function linesToMap(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

function mapToLines(map?: Record<string, string> | null): string {
  if (!map) return "";
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
}

function parseArgs(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quote: '"' | "'" | null = null;
  let escape = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escape) {
      cur += ch;
      escape = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escape = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur.length > 0) {
        out.push(cur);
        cur = "";
      }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

function formatArgs(args?: string[] | null): string {
  if (!args || args.length === 0) return "";
  return args
    .map((a) => (/\s|["']/.test(a) ? `"${a.replace(/(["\\])/g, "\\$1")}"` : a))
    .join(" ");
}

function emptyConfig(type: McpServerType): ServerConfig {
  if (type === "stdio") return { type, command: "", args: [], env: {} };
  return { type, url: "", headers: {} };
}

export function McpServerDialog({
  open,
  onOpenChange,
  cliID,
  projectPath,
  draft,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cliID: string;
  projectPath: string;
  draft: McpServerDraft | null;
  onSaved?: () => void;
}) {
  const [name, setName] = useState("");
  const [scope, setScope] = useState<McpScope>("user");
  const [type, setType] = useState<McpServerType>("stdio");
  const [command, setCommand] = useState("");
  const [argsText, setArgsText] = useState("");
  const [envText, setEnvText] = useState("");
  const [url, setUrl] = useState("");
  const [headersText, setHeadersText] = useState("");
  const [saving, setSaving] = useState(false);
  const [required, setRequired] = useState<string[]>([]);

  useEffect(() => {
    if (!open || !draft) return;
    const cfg = draft.config || emptyConfig("stdio");
    setName(draft.name || "");
    setScope(draft.scope || "user");
    setType(cfg.type || "stdio");
    setCommand(cfg.command || "");
    setArgsText(formatArgs(cfg.args));
    setEnvText(mapToLines(cfg.env));
    setUrl(cfg.url || "");
    setHeadersText(mapToLines(cfg.headers));
    setRequired(draft.required || []);
    setSaving(false);
  }, [open, draft]);

  const canSave = useMemo(() => {
    if (!name.trim()) return false;
    if (type === "stdio") return !!command.trim();
    return !!url.trim();
  }, [name, type, command, url]);

  const buildConfig = (): ServerConfig => {
    if (type === "stdio") {
      return {
        type: "stdio",
        command: command.trim(),
        args: parseArgs(argsText),
        env: linesToMap(envText),
      };
    }
    return {
      type,
      url: url.trim(),
      headers: linesToMap(headersText),
    };
  };

  const save = async () => {
    if (!draft || !canSave || saving) return;
    setSaving(true);
    try {
      const config = buildConfig();
      const previousJSON = draft.previous
        ? JSON.stringify(draft.previous)
        : "";
      await SaveMcpServer(
        cliID,
        name.trim(),
        scope,
        JSON.stringify(config),
        previousJSON,
        scope === "user" ? "" : projectPath,
      );
      toast.success("MCP server saved");
      onSaved?.();
      onOpenChange(false);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : String(e || "Save failed"));
    } finally {
      setSaving(false);
    }
  };

  const fieldClass =
    "w-full rounded-md bg-secondary/60 px-3 py-2 font-mono text-[12.5px] leading-relaxed placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30";

  const needsProject = scope !== "user" && !projectPath;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose
        size="lg"
        className="max-h-[min(88vh,680px)] overflow-y-auto"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{draft?.previous ? "Edit MCP server" : "Add MCP server"}</DialogTitle>
          <DialogDescription>
            {draft?.title
              ? `${draft.title}${draft.description ? `. ${draft.description}` : ""}`
              : "Review the command or URL, then save to this CLI."}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!needsProject) void save();
          }}
        >
          <div className="mt-4 space-y-3">
            <label className="block">
              <span className="mb-1.5 block text-[12px] font-medium">Name</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="server-name"
                autoFocus
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block min-w-0">
                <span className="mb-1.5 block text-[12px] font-medium">Type</span>
                <PillSelect
                  className="w-full"
                  value={type}
                  options={[
                    { value: "stdio", label: "stdio" },
                    { value: "http", label: "http" },
                    { value: "sse", label: "sse" },
                  ]}
                  onChange={(v) => setType(v as McpServerType)}
                />
              </label>
              <label className="block min-w-0">
                <span className="mb-1.5 block text-[12px] font-medium">Scope</span>
                <PillSelect
                  className="w-full"
                  value={scope}
                  options={[
                    { value: "user", label: "User" },
                    { value: "project", label: "Project" },
                    { value: "local", label: "Local" },
                  ]}
                  onChange={(v) => setScope(v as McpScope)}
                />
              </label>
            </div>

            {type === "stdio" ? (
              <>
                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-medium">Command</span>
                  <Input
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                    placeholder="npx"
                    className="font-mono text-[12.5px]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-medium">Args</span>
                  <Input
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    placeholder="-y @scope/package"
                    className="font-mono text-[12.5px]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-medium">Env</span>
                  <textarea
                    value={envText}
                    onChange={(e) => setEnvText(e.target.value)}
                    placeholder={"API_KEY=\nOTHER=value"}
                    rows={3}
                    spellCheck={false}
                    className={cn(fieldClass, "resize-y")}
                  />
                </label>
              </>
            ) : (
              <>
                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-medium">URL</span>
                  <Input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://…"
                    className="font-mono text-[12.5px]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[12px] font-medium">Headers</span>
                  <textarea
                    value={headersText}
                    onChange={(e) => setHeadersText(e.target.value)}
                    placeholder={"Authorization=Bearer …"}
                    rows={3}
                    spellCheck={false}
                    className={cn(fieldClass, "resize-y")}
                  />
                </label>
              </>
            )}

            {required.length > 0 ? (
              <p className="text-[12px] text-muted-foreground">
                Fill in before use: {required.join(", ")}.
              </p>
            ) : null}

            {needsProject ? (
              <p className="text-[12px] text-amber-600 dark:text-amber-400">
                Open a project to save with {scope} scope.
              </p>
            ) : null}
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 rounded-lg text-[12.5px]"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              className="h-8 rounded-lg text-[12.5px]"
              disabled={saving || !canSave || needsProject}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
