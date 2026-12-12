import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useQuery } from "qortex-query-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { CreatePullRequest, PullRequestCreateDefaults } from "../../../wailsjs/go/main/App";
import { TEXTAREA_CLASS } from "./PRComment";
import type { ActionResult } from "./types";

/** New PR for the checked-out branch, prefilled from its commits. */
export function PRCreate({
  path,
  onCreated,
}: {
  path: string;
  onCreated: () => void;
}) {
  const defaults = useQuery(["pr-create-defaults", path], {
    fetcher: () => PullRequestCreateDefaults(path),
    staleTime: 0,
    refetchOnSubscribe: "always",
    persist: false,
  });
  const d = defaults.data;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [base, setBase] = useState("");
  const [draft, setDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [touched, setTouched] = useState(false);

  // Prefill once per branch; never over what the user typed.
  useEffect(() => {
    if (!d?.ok || touched) return;
    setTitle(d.title);
    setBody(d.body);
    setBase(d.base);
  }, [d, touched]);

  if (!d) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Reading the branch
      </div>
    );
  }
  if (!d.ok) return <p className="py-8 text-center text-xs text-muted-foreground">{d.error}</p>;

  const submit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = (await CreatePullRequest(path, { title: title.trim(), body, base, draft })) as ActionResult;
      if (!res?.ok) {
        setError(res?.error || "GitHub rejected that.");
        return;
      }
      setTouched(false);
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex flex-col gap-3"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
      }}
    >
      <div className="flex min-w-0 items-center gap-2 text-[11.5px] text-muted-foreground">
        <span className="truncate font-mono">{d.branch}</span>
        <span className="shrink-0">into</span>
        <select
          value={base}
          onChange={(e) => setBase(e.target.value)}
          aria-label="Base branch"
          className="h-7 min-w-0 max-w-[16rem] rounded-md bg-secondary/70 px-1.5 font-mono text-[11.5px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {(d.bases?.length ? d.bases : [base]).map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
        {d.commits > 0 ? <span className="shrink-0">· {d.commits} commit{d.commits === 1 ? "" : "s"}</span> : null}
      </div>
      <input
        autoFocus
        value={title}
        onChange={(e) => {
          setTouched(true);
          setTitle(e.target.value);
        }}
        placeholder="Title"
        aria-label="Title"
        className="h-8 rounded-md bg-secondary/70 px-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      />
      <textarea
        value={body}
        onChange={(e) => {
          setTouched(true);
          setBody(e.target.value);
        }}
        placeholder="Description"
        aria-label="Description"
        rows={8}
        className={TEXTAREA_CLASS}
      />
      <label className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Switch checked={draft} onCheckedChange={setDraft} aria-label="Draft" />
        Draft
      </label>
      {error ? <p className="text-[11.5px] text-destructive">{error}</p> : null}
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={busy || !title.trim()} onClick={() => void submit()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {d.hasUpstream ? "Create pull request" : "Push and create"}
        </Button>
        <span className="text-[11px] text-muted-foreground">⌘↵</span>
      </div>
    </div>
  );
}
