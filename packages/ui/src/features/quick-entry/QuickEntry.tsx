import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Call } from "@/engine/runtime";
import { ArrowUp, Camera, ChevronDown, Folder, Loader2, X } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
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
import { projectAccent } from "@/lib/projectColors";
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
import { QuickEntryModePicker } from "./QuickEntryModePicker";
import { QuickEntryOptions } from "./QuickEntryOptions";
import {
  currentWorktree,
  pickPlace,
  placeOptions,
  resolveQuickEntryAgent,
  resolveQuickEntryProject,
  storedAgent,
  worktreeLabel,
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

// The New tab's chip and picker looks, so the two boxes read as one.
const CHIP_CLASS =
  "inline-flex h-7 max-w-[20rem] items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring aria-expanded:bg-accent aria-expanded:text-foreground disabled:opacity-50";
const TRIGGER_CLASS =
  "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 text-sm transition-colors hover:bg-hover focus-ring aria-expanded:bg-accent";

/** Floating prompt box. No PTY / session React state; submit goes straight to Go. */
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
  const rootRef = useRef<HTMLDivElement>(null);
  const projectTriggerRef = useRef<HTMLButtonElement>(null);
  const modeTriggerRef = useRef<HTMLButtonElement>(null);
  const inlinePickerRef = useRef<HTMLDivElement>(null);
  const { inputRef, elementRef } = usePromptInput();
  // Where the agent and model picker opens: under the box, which grows.
  const [pickerHost, setPickerHost] = useState<HTMLDivElement | null>(null);
  const modelPicker = useModelPicker(inputRef);
  const { search: modelSearch, setSearch: setModelSearch } = modelPicker.control;
  const known = useAgentModels();

  // Only one inline picker at a time: opening the agent/model picker closes project or mode.
  useEffect(() => {
    if (modelSearch !== null) setPicker(null);
  }, [modelSearch]);

  // Clicking anywhere else in the box dismisses an open inline picker.
  useEffect(() => {
    if (!picker) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        inlinePickerRef.current?.contains(target) ||
        projectTriggerRef.current?.contains(target) ||
        modeTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setPicker(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [picker]);

  const togglePicker = (next: Picker) => {
    setModelSearch(null);
    if (picker === next) {
      setPicker(null);
      inputRef.current?.focus();
    } else {
      setPicker(next);
    }
  };

  const closePicker = () => {
    setPicker(null);
    inputRef.current?.focus();
  };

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

  const projectOptions = useMemo(
    () => placeOptions(projects, worktrees, { projectId, worktree: worktreePath }),
    [projects, worktrees, projectId, worktreePath]
  );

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
        // The mode as shown, whatever the project's machine starts its chats in.
        chat: inChat ? { ...picked, permissionMode: mode } : null,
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

  const projectText = project
    ? worktree
      ? `${project.name} · ${worktreeLabel(worktree)}`
      : project.name
    : "Pick a project";

  // The New tab's composer, compact: the project it runs in on top, then a
  // prompt box with screenshot and agent/model/effort on the left and mode and
  // send on the right. Every picker opens inline under the box (which grows to fit).
  return (
    <div
      ref={rootRef}
      className="flex w-[640px] flex-col overflow-hidden rounded-2xl border border-border bg-rail p-1.5 text-foreground"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.preventDefault();
          if (picker) {
            closePicker();
          } else if (modelSearch !== null) {
            setModelSearch(null);
            inputRef.current?.focus();
          } else {
            void HideQuickEntry();
          }
        }
      }}
    >
      {/* Where it will run. */}
      <div className="flex h-9 shrink-0 items-center gap-1 px-1.5">
        <button
          ref={projectTriggerRef}
          type="button"
          aria-label="Project"
          aria-expanded={picker === "project"}
          className={CHIP_CLASS}
          onClick={() => togglePicker("project")}
          disabled={projects.length === 0}
        >
          <Folder
            className="size-3.5 shrink-0"
            style={project?.color ? { color: projectAccent(project.color) } : undefined}
          />
          <span className="truncate">{projectText}</span>
          <ChevronDown className="size-3 shrink-0" />
        </button>
        <IconButton
          label="Close"
          size="md"
          className="ml-auto"
          onClick={() => void HideQuickEntry()}
        >
          <X />
        </IconButton>
      </div>

      <div
        onClick={() => inputRef.current?.focus()}
        className="relative flex cursor-text flex-col gap-1.5 rounded-2xl border border-border/60 bg-card px-3.5 pb-2 pt-3 transition-colors focus-within:border-border"
      >
        {screenshot ? (
          <div className="flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
            <div className="group/image relative size-14 overflow-hidden rounded-lg border border-border/60">
              <img
                src={screenshot}
                alt="Attached screenshot"
                className="size-full object-cover"
              />
              <button
                type="button"
                aria-label="Remove screenshot"
                title="Remove screenshot"
                onClick={() => {
                  setScreenshot(null);
                  inputRef.current?.focus();
                }}
                className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-background/90 text-foreground opacity-0 transition-opacity focus-visible:opacity-100 group-hover/image:opacity-100"
              >
                <X className="size-2.5" />
              </button>
            </div>
          </div>
        ) : null}

        {dictating && dictation.phase !== "idle" ? (
          <DictationView phase={dictation.phase} text={dictation.text} before={text} />
        ) : null}
        <div className={cn("flex", dictating && "sr-only")}>
          <PromptInput
            {...menu.inputProps}
            ref={inputRef}
            autoFocus
            rows={2}
            value={text}
            disabled={busy || noProjects}
            ariaLabel="Prompt"
            placeholder={noProjects ? "Add a project in Qterm first" : "Ask the agent to start on something…"}
            onChange={(next, field) => {
              setText(next);
              menu.track(field);
            }}
            onSelect={menu.track}
            onKeyDown={(e) => {
              if (picker || menu.handleKey(e)) return;
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            className={cn("max-h-56 px-0.5 text-sm leading-relaxed", (busy || noProjects) && "opacity-60")}
          />
        </div>

        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <IconButton
            label="Attach a screenshot of the screen"
            size="md"
            active={Boolean(screenshot)}
            disabled={busy || capturing}
            className="-ml-1"
            onClick={() => void captureScreenshot()}
          >
            {capturing ? <Loader2 className="animate-spin" /> : <Camera />}
          </IconButton>

          {agents.length > 0 ? (
            <AgentModelPicker
              control={modelPicker.control}
              inlineIn={pickerHost}
              agents={agents}
              value={agentPick}
              emptyLabel="Agent"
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

          <span className="flex-1" />

          {inChat ? (
            <button
              ref={modeTriggerRef}
              type="button"
              aria-label="How much the agent may do without asking"
              aria-expanded={picker === "mode"}
              title={modeLook.hint}
              onClick={() => togglePicker("mode")}
              className={cn(TRIGGER_CLASS, modeLook.tone)}
            >
              <modeLook.Icon className="size-3.5 shrink-0" />
              <span>{modeLook.label}</span>
              <ChevronDown className="size-3 shrink-0" />
            </button>
          ) : null}

          <DictateButton inputRef={elementRef} disabled={busy} />

          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSend}
            aria-label="Start a new session with this prompt"
            title="Send"
            className="ml-1 flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-[opacity,transform] hover:opacity-85 active:scale-[0.96] focus-ring disabled:opacity-30"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
          </button>
        </div>
      </div>

      {picker ? null : menu.popup}
      <div ref={setPickerHost} />

      {picker ? (
        <div ref={inlinePickerRef}>
          {picker === "project" ? (
            <QuickEntryOptions
              options={projectOptions}
              empty="Add a project in Qterm first."
              onPick={(id) => {
                const place = pickPlace(id);
                setProjectId(place.projectId);
                setWorktreePath(place.worktree);
                closePicker();
              }}
              onClose={closePicker}
            />
          ) : inChat ? (
            <QuickEntryModePicker
              options={modeOptions(agent?.permissionModes, model)}
              selected={mode}
              onSelect={(next) => {
                choose({ ...picked, permissionMode: next });
                closePicker();
              }}
              onClose={closePicker}
            />
          ) : null}
        </div>
      ) : null}

      {error ? <p className="px-2.5 pt-1.5 text-xs text-destructive">{error}</p> : null}
      {notInstalled && agent ? (
        <p className="px-2.5 pt-1.5 text-xs text-status-waiting">
          {agent.name} isn't installed. Install it from Settings › Providers.
        </p>
      ) : null}
    </div>
  );
}
