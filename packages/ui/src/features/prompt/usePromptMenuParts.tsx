import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import type { PathIndex } from "@/lib/fuzzy";
import type { ReviewNote } from "@/features/review/reviewNotes";
import { namesOf, type NamedItem } from "./invocations";
import type { PromptBoxField, PromptBoxProps } from "./PromptInput";
import { PromptArgumentsHint } from "./PromptArgumentsHint";
import { PromptMenuList } from "./PromptMenuList";
import type { PromptMenuPlacement } from "./promptMenuPlacement";
import { replaceTyped, wrapIndex } from "./promptMatch";
import {
  commandMenuItems,
  mentionMenuItems,
  pullRequestMenuItems,
  type PromptCommand,
  type PromptMenuItem,
} from "./promptMenuItems";
import type { PromptNamesFound, PromptPullRequest, PromptTags } from "./promptSources";
import { parseTokens, type ParseTokens } from "./tokens";
import type { PromptTyping } from "./usePromptTyping";

/** What a box gives its menu, whoever loads what it offers. */
export type PromptBox = {
  value: string;
  onChange: (value: string) => void;
  inputRef: RefObject<PromptBoxField | null>;
  /** What the running chat offers. Absent: what the agent is known to have in that folder. */
  commands?: readonly (NamedItem & { argumentHint?: string })[];
  /** Commands the app carries out itself, ahead of the agent's. */
  appCommands?: readonly PromptCommand[];
  /** Opens the picker beside the box, searching for what is given: with it, the box offers "/model". */
  onPickModel?: (search?: string) => void;
  /** Comments on a diff the box may tag. */
  notes?: readonly ReviewNote[];
  placement?: PromptMenuPlacement;
  /** Off: no menu and no chips (a box that isn't a prompt right now). */
  enabled?: boolean;
};

type PromptMenuParts = PromptBox & {
  typing: PromptTyping;
  listed: PromptNamesFound;
  searchFiles: PathIndex<string>;
  tags: PromptTags;
  pullRequests: readonly PromptPullRequest[];
  /** Why there are none, or that they are on their way. */
  pullRequestsNote?: string | null;
  /** Draws a tag in the box. */
  Chip: PromptBoxProps["Chip"];
  iconOf?: (item: PromptMenuItem) => ReactNode;
};

export type PromptMenu = {
  /** Call first from the box's onKeyDown; true when the menu took the key. */
  handleKey: (event: KeyboardEvent<HTMLElement>) => boolean;
  /** Call from the box's onChange and onSelect, so the menu follows the caret. */
  track: (field: PromptBoxField) => void;
  open: boolean;
  /** Spread on the PromptInput. */
  inputProps: PromptBoxProps;
  popup: ReactNode;
};

const NO_COMMANDS: readonly PromptCommand[] = [];
const NO_TOKENS: ParseTokens = () => [];
const NO_ITEMS: PromptMenuItem[] = [];
const LABELS = { "/": "Commands", "@": "Files, sessions and agents", "#": "Pull requests" } as const;

// The app's, so it wins over an agent's command of the same name.
const MODEL_COMMAND = { name: "model", description: "Choose the agent, model and effort", app: true };
const PICKED_COMMAND = /^\/(\S+)\s+$/;
const TYPED_MODEL_COMMAND = /^\/model(?:\s+(.*))?$/;

/**
 * The menu every prompt box shares, given what it offers, opened by what is
 * being typed:
 *
 *   /   the agent's commands and skills (and "/mcp:" its MCP servers)
 *   @   the project's files, sessions, projects, agents and MCP servers
 *   #   the repository's pull requests
 *
 * What is picked goes in as text and shows as a chip in place (see
 * PromptInput). It needs nothing of the app around it; a box inside the app
 * uses `usePromptMenu`, which loads the rest. A new thing to tag is a source of
 * items (promptMenuItems.ts), a kind (tokens.ts) and a chip (TokenChip.tsx).
 */
export function usePromptMenuParts({
  value,
  onChange,
  inputRef,
  commands: given,
  appCommands: ownCommands = NO_COMMANDS,
  onPickModel,
  notes,
  placement = "above",
  enabled = true,
  typing,
  listed,
  searchFiles,
  tags,
  pullRequests,
  pullRequestsNote,
  Chip,
  iconOf,
}: PromptMenuParts): PromptMenu {
  const { caret, trigger } = typing;
  const { sign, query = "" } = trigger ?? {};
  const [highlight, setHighlight] = useState(0);
  // Escape hides the menu for the text as it stands; typing brings it back.
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const keyboardMove = useRef(false);

  const appCommands = useMemo<readonly PromptCommand[]>(
    () => (onPickModel ? [...ownCommands, { ...MODEL_COMMAND, run: () => onPickModel() }] : ownCommands),
    [ownCommands, onPickModel]
  );
  const commands = useMemo<readonly PromptCommand[]>(() => {
    const own = namesOf(appCommands).commands;
    const known = namesOf(listed.commands).commands;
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

  const names = useMemo(
    // The app's own commands go to no agent, so they are no chip.
    () => namesOf(commands.filter((c) => !c.app), listed.servers),
    [commands, listed.servers]
  );
  const parse = useCallback<ParseTokens>((text) => parseTokens(text, { names, notes }), [names, notes]);

  const items = useMemo(() => {
    if (sign === "/") return commandMenuItems(query, commands, listed.servers);
    if (sign === "@") return mentionMenuItems(query, searchFiles, listed.servers, tags);
    if (sign === "#") return pullRequestMenuItems(query, pullRequests);
    return NO_ITEMS;
  }, [sign, query, commands, listed.servers, searchFiles, tags, pullRequests]);

  const open = items.length > 0 && dismissedFor !== value;
  // Nothing to pick, but something to say.
  const empty = sign === "#" && items.length === 0 && dismissedFor !== value ? pullRequestsNote : null;
  // A command that takes something, picked and with none of it typed yet.
  const picked = enabled && !sign && dismissedFor !== value ? PICKED_COMMAND.exec(value)?.[1].toLowerCase() : undefined;
  const takes = picked && commands.find((c) => c.name.replace(/^\//, "").toLowerCase() === picked);
  const active = Math.min(highlight, Math.max(0, items.length - 1));

  const write = (next: { text: string; caret: number }) => {
    onChange(next.text);
    setHighlight(0);
    // Once React has the new text in the box, put the caret after the pick.
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  const pick = (index: number) => {
    const item = items[index];
    if (!item || !trigger) return;
    if (!item.run) {
      const space = /^\s/.test(value.slice(caret)) ? "" : " ";
      write(replaceTyped(value, trigger, caret, item.insert + space));
      return;
    }
    // Done in the app: what was typed goes, the rest of the message stays.
    const rest = replaceTyped(value, trigger, caret, "");
    const text = rest.text.trimStart();
    onChange(text);
    setHighlight(0);
    item.run();
  };

  /** "/model opus": past the space the menu is closed. */
  const typedModel = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (!enabled || !onPickModel || event.key !== "Enter" || event.shiftKey) return false;
    const typed = TYPED_MODEL_COMMAND.exec(value.trim());
    if (!typed) return false;
    onChange("");
    onPickModel(typed[1]);
    return true;
  };

  const menuKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    switch (event.key) {
      case "ArrowDown":
      case "ArrowUp":
        keyboardMove.current = true;
        setHighlight(wrapIndex(active, event.key === "ArrowDown" ? 1 : -1, items.length));
        return true;
      case "Enter":
      case "Tab":
        if (event.shiftKey) return false;
        pick(active);
        return true;
      case "Escape":
        setDismissedFor(value);
        return true;
      default:
        return false;
    }
  };

  const handleKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (event.metaKey || event.ctrlKey || event.altKey) return false;
    if (!(open || (empty && event.key === "Escape") ? menuKey(event) : typedModel(event))) return false;
    event.preventDefault();
    // Not for the list, dialog or window behind the box as well.
    event.stopPropagation();
    return true;
  };

  const { track: follow } = typing;
  const track = useCallback(
    (field: PromptBoxField) => {
      follow(field);
      setHighlight(0);
    },
    [follow]
  );

  return {
    handleKey,
    track,
    open,
    inputProps: { parse: enabled ? parse : NO_TOKENS, Chip, keepEscape: open || !!empty },
    popup:
      (open || empty) && sign ? (
        <PromptMenuList
          label={LABELS[sign]}
          items={items}
          empty={empty}
          active={active}
          placement={placement}
          iconOf={iconOf}
          keyboardMove={keyboardMove}
          onHover={setHighlight}
          onPick={pick}
        />
      ) : takes && takes.argumentHint?.trim() ? (
        <PromptArgumentsHint name={takes.name.replace(/^\//, "")} hint={takes.argumentHint.trim()} placement={placement} />
      ) : null,
  };
}
