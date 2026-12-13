import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Call } from "@wailsio/runtime";
import { ArrowUp, Camera, ChevronDown, Loader2, X } from "lucide-react";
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
type SubmitResult = { ok?: boolean; error?: string; sessionId?: string };

function normalizeScreenshotResult(raw: unknown): { dataUrl: string | null; error?: string } {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return { dataUrl: null };
    return {
      dataUrl: trimmed.startsWith("data:") ? trimmed : `data:image/png;base64,${trimmed}`,
    };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as {
      ok?: boolean;
      dataUrl?: string;
      imageDataUrl?: string;
      data?: string;
      error?: string;
    };
    if (obj.ok === false) {
      return { dataUrl: null, error: obj.error || "Couldn't capture screenshot" };
    }
    const value = (obj.dataUrl || obj.imageDataUrl || obj.data || "").trim();
    if (!value) return { dataUrl: null };
    return {
      dataUrl: value.startsWith("data:") ? value : `data:image/png;base64,${value}`,
    };
  }
  return { dataUrl: null };
}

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
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerIdx, setPickerIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const refresh = useCallback(async () => {
    try {
      const list = (await ListProjects()) as Project[];
      const next = Array.isArray(list) ? list : [];
      setProjects(next);
      setProjectId((current) => {
        const known = (id: string | null) => Boolean(id && next.some((p) => p.id === id));
        if (known(current)) return current;
        const last = readLastProject();
        if (known(last)) return last;
        return next[0]?.id ?? null;
      });
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not load projects."));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const off = EventsOn("quick-entry:shown", () => {
      setError(null);
      setPickerOpen(false);
      void refresh();
      requestAnimationFrame(() => inputRef.current?.focus());
    });
    return () => {
      off?.();
    };
  }, [refresh]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(160, Math.max(48, el.scrollHeight))}px`;
  }, [text]);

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

  const openPicker = () => {
    setPickerOpen((v) => {
      const next = !v;
      if (next) {
        const idx = projects.findIndex((p) => p.id === projectId);
        setPickerIdx(idx >= 0 ? idx : 0);
      }
      return next;
    });
  };

  const selectProject = (id: string) => {
    setProjectId(id);
    setPickerOpen(false);
    inputRef.current?.focus();
  };

  const captureScreenshot = async () => {
    if (capturing || busy) return;
    setCapturing(true);
    setError(null);
    try {
      const raw = await Call.ByName("main.App.CaptureQuickEntryScreenshot");
      const parsed = normalizeScreenshotResult(raw);
      if (parsed.error) {
        setError(parsed.error);
      } else if (parsed.dataUrl) {
        setScreenshot(parsed.dataUrl);
      }
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Couldn't capture screenshot"));
    } finally {
      setCapturing(false);
      inputRef.current?.focus();
    }
  };

  const submit = async () => {
    if (busy || !projectId || (!text.trim() && !screenshot)) return;
    setBusy(true);
    setError(null);
    try {
      const result = screenshot
        ? ((await Call.ByName(
            "main.App.SubmitQuickEntryWithImage",
            projectId,
            text,
            screenshot
          )) as SubmitResult | null)
        : await SubmitQuickEntry(projectId, text);
      if (!result?.ok) {
        setError(result?.error || "Could not start session");
        return;
      }
      writeLastProject(projectId);
      setText("");
      setScreenshot(null);
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex min-h-full items-start justify-center bg-transparent p-0 text-foreground"
      onKeyDown={(e) => {
        if (pickerOpen && projects.length > 0) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setPickerIdx((i) => (i + 1) % projects.length);
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setPickerIdx((i) => (i - 1 + projects.length) % projects.length);
            return;
          }
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            const chosen = projects[pickerIdx];
            if (chosen) selectProject(chosen.id);
            return;
          }
        }
        if (e.key === "Escape") {
          e.preventDefault();
          if (pickerOpen) {
            setPickerOpen(false);
            inputRef.current?.focus();
          } else {
            void HideQuickEntry();
          }
        }
      }}
    >
      <div
        ref={rootRef}
        className="w-[640px] overflow-hidden rounded-xl border border-border/60 bg-background/95 shadow-lg backdrop-blur-md"
      >
        <div className="flex items-center gap-2 border-b border-border/40 px-3 py-2">
          <button
            type="button"
            className="inline-flex max-w-[70%] items-center gap-1 truncate rounded-md px-2 py-1 text-[12.5px] font-medium text-foreground/90 hover:bg-secondary/60"
            onClick={openPicker}
            aria-expanded={pickerOpen}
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
          <div role="listbox" className="max-h-40 overflow-y-auto border-b border-border/40 py-1">
            {projects.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={p.id === projectId}
                className={cn(
                  "flex w-full items-center px-3 py-1.5 text-left text-[12.5px] hover:bg-secondary/50",
                  idx === pickerIdx && "bg-secondary/60",
                  p.id === projectId ? "font-medium text-foreground" : "text-muted-foreground",
                )}
                onMouseEnter={() => setPickerIdx(idx)}
                onClick={() => selectProject(p.id)}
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
            disabled={busy}
            placeholder="Ask an agent…"
            className="w-full resize-none overflow-y-auto bg-transparent text-[13.5px] leading-relaxed outline-none placeholder:text-muted-foreground/70 disabled:opacity-60"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (pickerOpen) return;
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
          />
          {screenshot ? (
            <div className="relative mt-2 w-fit">
              <img
                src={screenshot}
                alt="Attached screenshot"
                className="h-20 rounded-md border border-border/70 bg-muted/30 object-cover"
              />
              <button
                type="button"
                aria-label="Remove screenshot"
                title="Remove screenshot"
                onClick={() => {
                  setScreenshot(null);
                  inputRef.current?.focus();
                }}
                className="absolute -right-1.5 -top-1.5 flex size-5 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm transition-colors hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            </div>
          ) : null}
          {error ? <p className="mt-1 text-[12px] text-destructive">{error}</p> : null}
          <div className="mt-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy || capturing}
              onClick={() => void captureScreenshot()}
              aria-label="Capture screenshot"
              className={cn(
                "h-7 gap-1.5 px-2 text-[12px] text-muted-foreground hover:text-foreground",
                screenshot && "text-foreground"
              )}
            >
              {capturing ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Camera className="size-3.5" />
              )}
              Screenshot
            </Button>
            <Button
              type="button"
              size="icon"
              className="size-8 rounded-full"
              disabled={busy || !projectId || (!text.trim() && !screenshot)}
              onClick={() => void submit()}
              aria-label="Send"
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
