import {
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useUI } from "@/store/ui";
import { InvocationChips } from "./InvocationChips";
import { PromptMenuList, type PromptMenuPlacement } from "./PromptMenuList";
import { parseInvocations, removeInvocation, type Invocation, type NamedItem, type PromptNames } from "./invocations";
import { mentionToken, replaceToken, slashToken, wrapIndex } from "./promptMatch";
import { commandMenuItems, mentionMenuItems, type PromptCommand } from "./promptMenuItems";
import { useProjectFiles } from "./useProjectFiles";
import { usePromptItems } from "./usePromptItems";

type PromptMenuOptions = {
  value: string;
  onChange: (value: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  /** Whose files "@" offers. None: only servers. */
  projectId?: string;
  /** Where the agent will run. Default: the project's own folder. */
  folder?: string;
  /** Empty: the default agent. */
  adapterId?: string;
  /** What the running chat offers. Absent: what the agent is known to have in that folder. */
  commands?: readonly (NamedItem & { argumentHint?: string })[];
  /** Commands the app carries out itself, ahead of the agent's. */
  appCommands?: readonly PromptCommand[];
  placement?: PromptMenuPlacement;
  /** Off: no menu and no chips (a box that isn't a prompt right now). */
  enabled?: boolean;
};

export type PromptMenu = {
  /** Call first from the box's onKeyDown; true when the menu took the key. */
  handleKey: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** Call from the box's onChange and onSelect, so the menu follows the caret. */
  track: (input: HTMLTextAreaElement) => void;
  setCaret: (caret: number) => void;
  open: boolean;
  /** Spread on the box: an open menu closes on Escape before what is behind the box does. */
  inputProps: { "data-keep-escape"?: string };
  popup: ReactNode;
  /** Null without any, so a caller can leave its spacing out. */
  chips: ReactNode;
};

const NO_COMMANDS: readonly PromptCommand[] = [];

const byName = <T extends NamedItem>(items: readonly T[]) =>
  new Map(items.map((item) => [item.name.replace(/^\//, "").toLowerCase(), item]));

/**
 * The menu every prompt box shares: "/" for the agent's commands, skills and
 * MCP servers, "@" for the project's files and those servers, and the chips
 * that show what a message calls. So a skill can be picked wherever the user
 * writes to an agent.
 */
export function usePromptMenu({
  value,
  onChange,
  inputRef,
  projectId,
  folder,
  adapterId = "",
  commands: given,
  appCommands = NO_COMMANDS,
  placement = "above",
  enabled = true,
}: PromptMenuOptions): PromptMenu {
  const [caret, setCaret] = useState(0);
  const [highlight, setHighlight] = useState(0);
  // Escape hides the menu for the text as it stands; typing brings it back.
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const keyboardMove = useRef(false);

  const typedCommand = enabled ? slashToken(value, caret) : undefined;
  const typedMention = enabled && typedCommand === undefined ? mentionToken(value, caret) : undefined;

  const projectPath = useUI((s) => (projectId ? s.projects.find((p) => p.id === projectId)?.path || "" : ""));
  const asking = typedCommand !== undefined || typedMention !== undefined;
  const listed = usePromptItems(adapterId, folder ?? projectPath, enabled, asking);
  const files = useProjectFiles(projectId, typedMention !== undefined);
  const fileQuery = useDeferredValue(typedMention);

  const commands = useMemo<readonly PromptCommand[]>(() => {
    const own = byName(appCommands);
    const known = byName(listed.commands);
    const theirs = given?.length ? given : listed.commands;
    return [
      ...appCommands,
      ...theirs.flatMap((command): PromptCommand[] => {
        const name = command.name.replace(/^\//, "");
        const key = name.toLowerCase();
        return own.has(key) ? [] : [{ ...command, name, skill: known.get(key)?.skill }];
      }),
    ];
  }, [appCommands, given, listed.commands]);

  const names = useMemo<PromptNames>(
    // The app's own commands go to no agent, so they are no chip.
    () => ({ commands: byName(commands.filter((c) => !c.app)), servers: byName(listed.servers) }),
    [commands, listed.servers]
  );
  const invocations = useMemo(
    () => (enabled ? parseInvocations(value, names) : []),
    [enabled, value, names]
  );

  const items = useMemo(() => {
    if (typedCommand !== undefined) return commandMenuItems(typedCommand, commands, listed.servers);
    if (typedMention !== undefined && fileQuery !== undefined) {
      return mentionMenuItems(fileQuery, files, listed.servers);
    }
    return [];
  }, [typedCommand, typedMention, fileQuery, commands, listed.servers, files]);

  const open = items.length > 0 && dismissedFor !== value;
  const active = Math.min(highlight, Math.max(0, items.length - 1));

  const write = (next: { text: string; caret: number }) => {
    onChange(next.text);
    setCaret(next.caret);
    setHighlight(0);
    // Once React has the new text in the box, put the caret after the pick.
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  const pick = (index: number) => {
    const item = items[index];
    const token = typedCommand ?? typedMention;
    if (!item || token === undefined) return;
    if (!item.run) {
      write(replaceToken(value, caret, token, item.insert));
      return;
    }
    // Done in the app: what was typed goes, the rest of the message stays.
    const rest = replaceToken(value, caret, token, "");
    const text = rest.text.trimStart();
    write({ text, caret: Math.max(0, rest.caret - (rest.text.length - text.length)) });
    item.run();
  };

  const handleKey = (event: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open || event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey) return false;
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        keyboardMove.current = true;
        setHighlight(wrapIndex(active, event.key === "ArrowDown" ? 1 : -1, items.length));
        break;
      case "Enter":
      case "Tab":
        if (event.shiftKey) return false;
        pick(active);
        break;
      case "Escape":
        setDismissedFor(value);
        break;
      default:
        return false;
    }
    event.preventDefault();
    // Not for the list, dialog or window behind the box as well.
    event.stopPropagation();
    return true;
  };

  const track = useCallback((input: HTMLTextAreaElement) => {
    setCaret(input.selectionStart);
    setHighlight(0);
  }, []);

  const remove = (invocation: Invocation) => {
    const text = removeInvocation(value, invocation);
    write({ text, caret: Math.min(invocation.start, text.length) });
  };

  return {
    handleKey,
    track,
    setCaret,
    open,
    inputProps: { "data-keep-escape": open ? "" : undefined },
    popup: open ? (
      <PromptMenuList
        label={typedCommand !== undefined ? "Commands" : "Files"}
        items={items}
        active={active}
        placement={placement}
        keyboardMove={keyboardMove}
        onHover={setHighlight}
        onPick={pick}
      />
    ) : null,
    chips:
      invocations.length > 0 ? <InvocationChips invocations={invocations} onRemove={remove} /> : null,
  };
}
