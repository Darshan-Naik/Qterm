import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, ChevronDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  HideQuickEntry,
  ListProjects,
  ResizeQuickEntry,
  SubmitQuickEntry,
} from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

type Project = { id: string; name: string; path: string };

const LAST_PROJECT_KEY = "qterm.quickEntryProject";

function readLastProject(): string | null {
  try {
    return window.localStorage.getItem(LAST_PROJECT_KEY);
  } catch {
    return null;
  }
}

function writeLastProject(projectId: string) {
  try {
    window.localStorage.setItem(LAST_PROJECT_KEY, projectId);
  } catch {
    // ignore
  }
}

/** Floating prompt box. No PTY / session React state — submit goes straight to Go. */
export function QuickEntry() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const refresh = useCallback(async () => {
    const list = (await ListProjects()) as Project[];
    const projects = Array.isArray(list) ? list : [];
    setProjects(projects);
    setProjectId((current) => {
      const known = (id: string | null) => Boolean(id && projects.some((p) => p.id === id));
      if (known(current)) return current;
      const last = readLastProject();
      if (known(last)) return last;
      return projects[0]?.id ?? null;
    });
  }, []);

  useEffect(() => {
    void refresh();
    const off = EventsOn("quick-entry:shown", () => {
      setError(null);
      void refresh();
      requestAnimationFrame(() => inputRef.current?.focus());
    });
    return () => {
      off?.();
    };
  }, [refresh]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let lastHeight = 0;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const height = Math.ceil(root.getBoundingClientRect().height);
        if (height === lastHeight) return;
        lastHeight = height;
        void ResizeQuickEntry(height);
      });
    });
    observer.observe(root);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  const project = projects.find((p) => p.id === projectId);

  const submit = async () => {
    if (busy || !projectId || !text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const result = await SubmitQuickEntry(projectId, text);
      if (!result?.ok) {
        setError(result?.error || "Could not start session");
        return;
      }
      writeLastProject(projectId);
      setText("");
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full items-start justify-center bg-transparent p-0 text-foreground">
      <div
        ref={rootRef}
        className="w-[640px] overflow-hidden rounded-xl border border-border/60 bg-background/95 shadow-lg backdrop-blur-md"
      >
        <div className="flex items-center gap-2 border-b border-border/40 px-3 py-2">
          <button
            type="button"
            className="inline-flex max-w-[70%] items-center gap-1 truncate rounded-md px-2 py-1 text-[12.5px] font-medium text-foreground/90 hover:bg-secondary/60"
            onClick={() => setPickerOpen((v) => !v)}
          >
            <span className="truncate">{project?.name || "Pick a project"}</span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
          <button
            type="button"
            className="ml-auto inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
            onClick={() => void HideQuickEntry()}
            aria-label="Close"
          >
            <X className="size-3.5" />
          </button>
        </div>

        {pickerOpen ? (
          <div className="max-h-40 overflow-y-auto border-b border-border/40 py-1">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                className={cn(
                  "flex w-full items-center px-3 py-1.5 text-left text-[12.5px] hover:bg-secondary/50",
                  p.id === projectId ? "text-foreground" : "text-muted-foreground",
                )}
                onClick={() => {
                  setProjectId(p.id);
                  setPickerOpen(false);
                  inputRef.current?.focus();
                }}
              >
                {p.name}
              </button>
            ))}
            {!projects.length ? (
              <p className="px-3 py-2 text-[12px] text-muted-foreground">Add a project in Qterm first.</p>
            ) : null}
          </div>
        ) : null}

        <div className="px-3 py-2">
          <textarea
            ref={inputRef}
            rows={2}
            value={text}
            placeholder="Ask an agent…"
            className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed outline-none placeholder:text-muted-foreground/70"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                void HideQuickEntry();
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          {error ? <p className="mt-1 text-[12px] text-destructive">{error}</p> : null}
          <div className="mt-2 flex items-center justify-end">
            <Button
              type="button"
              size="icon"
              className="size-8 rounded-full"
              disabled={busy || !projectId || !text.trim()}
              onClick={() => void submit()}
              aria-label="Send"
            >
              <ArrowUp className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
