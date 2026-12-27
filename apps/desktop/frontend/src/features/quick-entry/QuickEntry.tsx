import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Call } from "@wailsio/runtime";
import { ArrowUp, Camera, ChevronDown, Loader2, X } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { Button } from "@/components/ui/button";
import { AgentModelPicker, useModelPicker, type AgentPick, type ChatBoosts } from "@/features/agent-choices";
import type { ChatChoices } from "@/features/chat/chatChoices";
import { MODE_LOOKS, modeOptions } from "@/features/chat/composer/modeLooks";
import { useAgentModels } from "@/features/chat/useAgentModels";
import { fetchChatDefaults } from "@/features/chat/useChatDefaults";
import { toAgentAdapter, type AgentAdapter } from "@/hooks/useAgentAdapters";
import { useUnsavedWork } from "@/hooks/useUnsavedWork";
import {
  DictateButton,
  DictationView,
  useDictation,
  useDictationEscape,
  useInlineDictation,
} from "@/features/dictation";
import { PromptInput, usePromptInput, usePromptMenu } from "@/features/prompt";
import { checkoutId } from "@/lib/checkout";
import { fetchAgentInstalls } from "@/lib/agentInstalls";
import { modeInForce } from "@/lib/permissionModes";
import { agentsInUse, type AgentCLI } from "@/lib/providers";
import { readDevice, readDeviceJSON, writeDevice, writeDeviceJSON } from "@/lib/deviceStore";
import { cn } from "@/lib/utils";
import {
  DefaultAdapterID,
  GetConfig,
  HideQuickEntry,
  ListAgentCLIs,
  ListProjects,
  QuickEntryWorktrees,
  ResizeQuickEntry,
} from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { QuickEntryOptions } from "./QuickEntryOptions";
import {
  currentWorktree,
  pickPlace,
  placeOptions,
  resolveQuickEntryAgent,
  resolveQuickEntryProject,
  storedAgent,
  worktreeLabel,
  type QuickEntryOption,
  type QuickEntryWorktrees as Worktrees,
} from "./quickEntryChoices";

type Project = { id: string; name: string; path: string; color?: string };
type Picker = "project" | "mode";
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
const LAST_WORKTREE_KEY = "qterm.quickEntryWorktree";
const MEMORY_KEY = "qterm.quickEntry";

/** Floating prompt box. No PTY / session React state — submit goes straight to Go. */
export function QuickEntry() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  // Only means anything in the project it was picked for, so it is kept with it.
  const [worktreePath, setWorktreePath] = useState(() => readDevice(LAST_WORKTREE_KEY) ?? "");
  const [worktrees, setWorktrees] = useState<Worktrees>(null);
  const [agents, setAgents] = useState<AgentAdapter[]>([]);
  const [agentId, setAgentId] = useState<string | null>(null);
  const [chatView, setChatView] = useState(true);
  // Where each agent's chats start, and what was picked here instead, for this box only.
  const [defaults, setDefaults] = useState<Record<string, ChatChoices>>({});
  const [choices, setChoices] = useState<Record<string, ChatChoices>>({});
  const [boosts, setBoosts] = useState<Record<string, ChatBoosts>>({});
  const [text, setText] = useState("");
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState<Picker | null>(null);
  useUnsavedWork("quick-entry", text.trim() !== "" || screenshot !== null);
  const [pickerIdx, setPickerIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const { inputRef, elementRef } = usePromptInput();
  // Where the agent and model picker opens: under the box, which grows.
  const [pickerHost, setPickerHost] = useState<HTMLDivElement | null>(null);
  const modelPicker = useModelPicker(inputRef);
  const { setSearch: setModelSearch } = modelPicker.control;
  const known = useAgentModels();

  const refresh = useCallback(async () => {
    // On its own: git is asked about every project, and the box needn't wait.
    void QuickEntryWorktrees()
      .then((known) => setWorktrees((known ?? {}) as NonNullable<Worktrees>))
      .catch(() => setWorktrees((known) => known ?? {}));
    try {
      const [list, clis, cfg, installs, fallback, starts] = await Promise.all([
        ListProjects(),
        ListAgentCLIs(),
        GetConfig(),
        fetchAgentInstalls(),
        DefaultAdapterID().catch(() => ""),
        fetchChatDefaults().catch(() => ({})),
      ]);
      const next = Array.isArray(list) ? (list as Project[]) : [];
      setProjects(next);
      setLoaded(true);
      const ids = next.map((p) => p.id);
      setProjectId((current) =>
        current && ids.includes(current)
          ? current
          : resolveQuickEntryProject(ids, readDevice(LAST_PROJECT_KEY), cfg?.activeScope)
      );
      // Agents only: the plain terminal is a shell, not one to send a prompt to.
      const disabled =
        ((cfg as { disabledProviders?: Record<string, boolean | undefined> | null } | null)
          ?.disabledProviders ?? {}) as Record<string, boolean | undefined>;
      const offered = agentsInUse(clis as AgentCLI[] | null, disabled as Record<string, boolean>).map((c) =>
        toAgentAdapter(c, installs)
      );
      setAgents(offered);
      setChatView(String(cfg?.defaultSessionView ?? "").toLowerCase() !== "cli");
      setDefaults(starts);
      setAgentId((current) =>
        current && offered.some((a) => a.id === current)
          ? current
          : resolveQuickEntryAgent(
              offered.map((a) => a.id),
              storedAgent(readDeviceJSON(MEMORY_KEY, null)),
              fallback || undefined
            )
      );
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not load projects."));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const off = EventsOn("quick-entry:shown", () => {
      setError(null);
      setPicker(null);
      setModelSearch(null);
      void refresh();
      requestAnimationFrame(() => inputRef.current?.focus());
    });
    return () => {
      off?.();
    };
  }, [refresh, setModelSearch]);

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
  const worktree = currentWorktree(worktrees, { projectId, worktree: worktreePath });
  const agent = agents.find((a) => a.id === agentId);
  const menu = usePromptMenu({
    value: text,
    onChange: setText,
    inputRef,
    checkout: projectId ? checkoutId(projectId, worktree?.path) : undefined,
    folder: worktree?.path || project?.path,
    adapterId: agentId ?? undefined,
    // The window hugs the box, so a floating list would be cut off.
    placement: "inline",
    onPickModel: modelPicker.show,
  });
  const dictating = useInlineDictation(elementRef);
  const dictation = useDictation();
  useDictationEscape();
  const notInstalled = agent ? !agent.installed : false;
  // Mode, model and effort only mean something for a session that opens as a chat.
  const inTerminal = useCallback((id: string) => !(chatView && agents.find((a) => a.id === id)?.chat), [agents, chatView]);
  const inChat = !!agent && !inTerminal(agent.id);
  const picked: ChatChoices = (agentId && (choices[agentId] ?? defaults[agentId])) || {};
  const agentModels = (agentId && known[agentId]) || [];
  const model = picked.model ? agentModels.find((m) => m.id === picked.model) : agentModels[0];
  const mode = modeInForce(picked.permissionMode, agent?.permissionModes, model);
  const modeLook = MODE_LOOKS[mode];
  const agentPick = useMemo<AgentPick | null>(
    () => (agentId ? { adapterId: agentId, model: picked.model, effort: picked.effort } : null),
    [agentId, picked.model, picked.effort]
  );

  const choose = (next: ChatChoices) => {
    if (agentId) setChoices((current) => ({ ...current, [agentId]: next }));
  };

  const options: QuickEntryOption[] = useMemo(() => {
    switch (picker) {
      case "project":
        return placeOptions(projects, worktrees, { projectId, worktree: worktreePath });
      case "mode":
        return modeOptions(agent?.permissionModes, model).map(({ id, label, hint, disabled }) => ({
          id,
          label,
          hint,
          disabled,
          checked: id === mode,
        }));
      default:
        return [];
    }
  }, [picker, projects, projectId, worktrees, worktreePath, agent, mode, model]);

  const openPicker = (next: Picker) => {
    if (picker === next) {
      setPicker(null);
      return;
    }
    setPicker(next);
    setModelSearch(null);
    // Starts on the current pick; the list is rebuilt for the new picker on render.
    setPickerIdx(-1);
  };

  useEffect(() => {
    if (!picker || pickerIdx >= 0) return;
    const idx = options.findIndex((o) => o.checked);
    setPickerIdx(idx >= 0 ? idx : 0);
  }, [picker, pickerIdx, options]);

  const pick = (id: string) => {
    switch (picker) {
      case "project": {
        const place = pickPlace(id);
        setProjectId(place.projectId);
        setWorktreePath(place.worktree);
        break;
      }
      case "mode":
        choose({ ...picked, permissionMode: id });
        break;
    }
    setPicker(null);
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

  const noProjects = loaded && projects.length === 0;
  const canSend = Boolean(projectId) && !notInstalled && (text.trim().length > 0 || screenshot !== null) && !busy;

  const submit = async () => {
    if (!canSend || !projectId) return;
    setBusy(true);
    setError(null);
    try {
      const result = (await Call.ByName("main.App.SubmitQuickEntryWith", {
        projectId,
        worktree: worktree?.path ?? "",
        text,
        imageDataUrl: screenshot ?? "",
        adapterId: agentId ?? "",
        chat: inChat && agentId && choices[agentId] ? picked : null,
        boosts: (inChat && agentId && boosts[agentId]) || {},
      })) as SubmitResult | null;
      if (!result?.ok) {
        setError(result?.error || "Could not start session");
        return;
      }
      writeDevice(LAST_PROJECT_KEY, projectId);
      writeDevice(LAST_WORKTREE_KEY, worktree?.path || null);
      if (agentId) writeDeviceJSON(MEMORY_KEY, { agent: agentId });
      setText("");
      setScreenshot(null);
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Failed"));
    } finally {
      setBusy(false);
    }
  };

  const chip =
    "inline-flex min-w-0 items-center gap-1 truncate rounded-md px-2 py-1 text-[12.5px] hover:bg-secondary/60";
  return (
    <div
      className="flex min-h-full items-start justify-center bg-transparent p-0 text-foreground"
      onKeyDown={(e) => {
        if (picker && options.length > 0) {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setPickerIdx((i) => (i + 1) % options.length);
            return;
          }
          if (e.key === "ArrowUp") {
            e.preventDefault();
            setPickerIdx((i) => (i - 1 + options.length) % options.length);
            return;
          }
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            const chosen = options[pickerIdx];
            if (chosen && !chosen.disabled) pick(chosen.id);
            return;
          }
        }
        if (e.key === "Escape") {
          e.preventDefault();
          if (picker) {
            setPicker(null);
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
        <div className="flex items-center gap-1 border-b border-border/40 px-3 py-2">
          <button
            type="button"
            className={cn(chip, "max-w-[45%] font-medium text-foreground/90")}
            onClick={() => openPicker("project")}
            disabled={projects.length === 0}
            aria-expanded={picker === "project"}
          >
            {project ? <ProjectDot color={project.color} className="mr-0.5 size-2" /> : null}
            <span className="truncate">{project?.name || "Pick a project"}</span>
            {project && worktree ? (
              <span className="min-w-0 truncate font-normal text-muted-foreground">{worktreeLabel(worktree)}</span>
            ) : null}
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

        {picker ? (
          <QuickEntryOptions
            label={picker}
            options={options}
            activeIdx={pickerIdx}
            empty={picker === "project" ? "Add a project in Qterm first." : undefined}
            onHover={setPickerIdx}
            onPick={pick}
          />
        ) : null}

        <div className="px-3 py-2">
          {dictating && dictation.phase !== "idle" ? (
            <DictationView phase={dictation.phase} text={dictation.text} before={text} />
          ) : null}
          <div className={cn("flex", dictating && "sr-only")}>
            <PromptInput
              {...menu.inputProps}
              ref={inputRef}
              rows={2}
              value={text}
              disabled={busy || noProjects}
              ariaLabel="Prompt"
              placeholder={noProjects ? "Add a project in Qterm first" : "Ask an agent…"}
              onChange={(next, field) => {
                setText(next);
                menu.track(field);
              }}
              onSelect={menu.track}
              onKeyDown={(e) => {
                if (picker || menu.handleKey(e)) return;
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void submit();
                }
              }}
              className={cn("max-h-40 text-[13.5px] leading-relaxed", (busy || noProjects) && "opacity-60")}
            />
          </div>
          {picker ? null : menu.popup}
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
          {notInstalled && agent ? (
            <p className="mt-1 text-[12px] text-muted-foreground">
              {agent.name} isn't installed. Install it from Settings.
            </p>
          ) : null}
          {error ? <p className="mt-1 text-[12px] text-destructive">{error}</p> : null}
          <div className="mt-2 flex items-center gap-1">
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
            {agents.length ? (
              <AgentModelPicker
                control={modelPicker.control}
                inlineIn={pickerHost}
                agents={agents}
                value={agentPick}
                emptyLabel="Pick an agent"
                inTerminal={inTerminal}
                onChange={({ adapterId: id, model, effort }) => {
                  setAgentId(id);
                  setChoices((current) => ({ ...current, [id]: { ...(current[id] ?? defaults[id]), model, effort } }));
                }}
                boosts={agentId ? boosts[agentId] : undefined}
                onBoosts={(next) => {
                  if (agentId) setBoosts((current) => ({ ...current, [agentId]: next }));
                }}
              />
            ) : null}
            <div className="ml-auto flex items-center gap-1">
              {inChat ? (
                <button
                  type="button"
                  className={cn(chip, "h-7 text-[12px] font-medium", modeLook.tone)}
                  onClick={() => openPicker("mode")}
                  aria-expanded={picker === "mode"}
                  title={modeLook.hint}
                >
                  <modeLook.Icon className="size-3.5 shrink-0" />
                  <span className="truncate">{modeLook.label}</span>
                  <ChevronDown className="size-3 shrink-0" />
                </button>
              ) : null}
              <DictateButton inputRef={elementRef} disabled={busy} />
              <Button
                type="button"
                size="icon"
                className="size-8 rounded-full"
                disabled={!canSend}
                onClick={() => void submit()}
                aria-label="Send"
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
              </Button>
            </div>
          </div>
        </div>
        <div ref={setPickerHost} />
      </div>
    </div>
  );
}
