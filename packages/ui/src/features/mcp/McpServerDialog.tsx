import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Textarea } from "@/components/ui/textarea";
import { SaveMcpServer } from "./api";
import { formatArgs, linesToMap, mapToLines, parseArgs } from "./serverText";
import type { McpScope, McpServerDraft, McpServerType, ServerConfig } from "./types";

const SCOPES: { value: McpScope; label: string; about: string }[] = [
  { value: "user", label: "All projects", about: "Yours, in every project." },
  { value: "project", label: "This project", about: "Kept in the project, for everyone who works on it." },
  { value: "local", label: "Only me here", about: "This project only, kept out of its files." },
];

function emptyConfig(type: McpServerType): ServerConfig {
  if (type === "stdio") return { type, command: "", args: [], env: {} };
  return { type, url: "", headers: {} };
}

export function McpServerDialog({
  open,
  onOpenChange,
  cliID,
  scopes,
  projectPath,
  draft,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  cliID: string;
  /** Where this agent can keep a server. */
  scopes: readonly McpScope[];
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
    setScope(scopes.includes(draft.scope) ? draft.scope : "user");
    setType(cfg.type || "stdio");
    setCommand(cfg.command || "");
    setArgsText(formatArgs(cfg.args));
    setEnvText(mapToLines(cfg.env));
    setUrl(cfg.url || "");
    setHeadersText(mapToLines(cfg.headers));
    setRequired(draft.required || []);
    setSaving(false);
  }, [open, draft, scopes]);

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
        projectPath,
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

  const needsProject = scope !== "user" && !projectPath;
  const nonTextDirty = !!draft && (type !== (draft.config?.type || "stdio") || scope !== (scopes.includes(draft.scope) ? draft.scope : "user"));

  return (
    <Dialog open={open} dirty={nonTextDirty} onOpenChange={onOpenChange}>
      <DialogContent
        showClose
        size="lg"
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{draft?.previous ? "Edit MCP server" : "Add MCP server"}</DialogTitle>
          <DialogDescription>
            {draft?.title
              ? `${draft.title}${draft.description ? `. ${draft.description}` : ""}`
              : "Review the command or URL, then save."}
          </DialogDescription>
        </DialogHeader>

        <form className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            if (!needsProject) void save();
          }}
        >

          <DialogBody className="space-y-4">
            <label className="block space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">Name</span>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="server-name"
                autoFocus
              />
            </label>

            <div className="flex flex-wrap gap-x-6 gap-y-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-muted-foreground">Type</span>
                <Segmented<McpServerType>
                  label="Type"
                  size="md"
                  value={type}
                  options={[
                    { value: "stdio", label: "stdio" },
                    { value: "http", label: "http" },
                    { value: "sse", label: "sse" },
                  ]}
                  onChange={setType}
                />
              </div>
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-muted-foreground">Available in</span>
                <Segmented
                  label="Available in"
                  size="md"
                  value={scope}
                  options={SCOPES.filter((s) => scopes.includes(s.value))}
                  onChange={setScope}
                />
                <p className="text-xs text-muted-foreground">{SCOPES.find((s) => s.value === scope)?.about}</p>
              </div>
            </div>

            {type === "stdio" ? (
              <>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">Command</span>
                  <Input
                    value={command}
                    onChange={(e) => setCommand(e.target.value)}
                    placeholder="npx"
                    className="font-mono text-sm"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">Args</span>
                  <Input
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    placeholder="-y @scope/package"
                    className="font-mono text-sm"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">Env</span>
                  <Textarea
                    value={envText}
                    onChange={(e) => setEnvText(e.target.value)}
                    placeholder={"API_KEY=\nOTHER=value"}
                    rows={3}
                    spellCheck={false}
                    className="min-h-[80px] font-mono text-sm"
                  />
                </label>
              </>
            ) : (
              <>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">URL</span>
                  <Input
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://…"
                    className="font-mono text-sm"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-muted-foreground">Headers</span>
                  <Textarea
                    value={headersText}
                    onChange={(e) => setHeadersText(e.target.value)}
                    placeholder={"Authorization=Bearer …"}
                    rows={3}
                    spellCheck={false}
                    className="min-h-[80px] font-mono text-sm"
                  />
                </label>
              </>
            )}

            {required.length > 0 ? (
              <p className="text-sm text-muted-foreground">
                Fill in before use: {required.join(", ")}.
              </p>
            ) : null}

            {needsProject ? (
              <p className="text-sm text-status-waiting">
                Open a project to save with {scope} scope.
              </p>
            ) : null}

          </DialogBody>

          <DialogFooter>
            <Button
              size="sm"
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              type="submit"
              disabled={saving || !canSave || needsProject}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
