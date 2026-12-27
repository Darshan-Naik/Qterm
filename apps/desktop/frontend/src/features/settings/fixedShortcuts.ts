import { IS_MAC } from "@/lib/platform";
import type { ShortcutGroup } from "@/lib/shortcuts";
import { formatShortcutKey } from "@/lib/shortcutLabel";

// Keys that are the same for everyone: the system's own, the editor's, and the
// ones a list handles while it has focus. Listed so they can be found.

export type InfoRow = {
  id: string;
  label: string;
  description?: string;
  keys: string[];
  altKeys?: string[];
  searchExtra?: string;
};

const mod = formatShortcutKey("mod");
const alt = formatShortcutKey("alt");
const shift = formatShortcutKey("shift");

/** Beside the rebindable shortcuts of a group. */
export const GROUP_ROWS: Partial<Record<ShortcutGroup, InfoRow[]>> = {
  Project: [
    {
      id: "project-by-index",
      label: "Switch to project 1 to 9",
      description: "By its place in the sidebar",
      keys: [mod, "1–9"],
      searchExtra: "cmd 1 2 3 4 5 6 7 8 9 index",
    },
  ],
  Terminal: [
    {
      id: "session-by-index",
      label: "Switch to session 1 to 9",
      description: "By its place in the active project",
      keys: [mod, alt, "1–9"],
      searchExtra: "cmd alt opt 1 2 3 4 5 6 7 8 9 index",
    },
    { id: "terminal-copy", label: "Copy the selection", keys: IS_MAC ? [mod, "C"] : [mod, shift, "C"], searchExtra: "copy" },
    ...(IS_MAC
      ? [
          { id: "terminal-paste", label: "Paste", keys: [mod, "V"], searchExtra: "paste" },
          { id: "terminal-select-all", label: "Select all", keys: [mod, "A"], searchExtra: "Mod+A" },
          { id: "terminal-clear", label: "Clear the terminal", keys: [mod, "K"], searchExtra: "Mod+K scrollback" },
        ]
      : []),
  ],
};

/** Groups with nothing to rebind. */
export const FIXED_GROUPS: { title: string; rows: InfoRow[] }[] = [
  {
    title: "Chat",
    rows: [
      {
        id: "chat-recommended",
        label: "Send the recommended answer",
        description: "With nothing written",
        keys: [mod, "↵"],
        searchExtra: "next step enter agent question",
      },
    ],
  },
  {
    title: "Editor",
    rows: [
      { id: "editor-save", label: "Save file", keys: [mod, "S"], searchExtra: "Mod+S" },
      { id: "editor-find", label: "Find", keys: [mod, "F"], searchExtra: "Mod+F" },
      { id: "editor-replace", label: "Replace", keys: [mod, alt, "F"], searchExtra: "Mod+Alt+F" },
      { id: "editor-find-next", label: "Find next", keys: [mod, "G"], searchExtra: "Mod+G" },
      { id: "editor-find-prev", label: "Find previous", keys: [mod, shift, "G"], searchExtra: "Mod+Shift+G" },
      { id: "editor-format", label: "Format document", keys: [alt, shift, "F"], searchExtra: "Alt+Shift+F" },
      { id: "editor-comment", label: "Toggle line comment", keys: [mod, "/"], searchExtra: "Mod+/" },
      { id: "editor-multi-cursor", label: "Add cursor to next match", keys: [mod, "D"], searchExtra: "Mod+D" },
      { id: "editor-move-up", label: "Move line up", keys: [alt, "↑"], searchExtra: "Alt+ArrowUp" },
      { id: "editor-move-down", label: "Move line down", keys: [alt, "↓"], searchExtra: "Alt+ArrowDown" },
      { id: "editor-copy-down", label: "Copy line down", keys: [alt, shift, "↓"], searchExtra: "Alt+Shift+ArrowDown" },
      {
        id: "editor-definition",
        label: "Go to definition",
        description: "On a declaration, its usages",
        keys: ["F12"],
        altKeys: [mod, "Click"],
        searchExtra: "F12 Cmd+Click definition jump",
      },
      {
        id: "editor-usages",
        label: "Find usages",
        keys: [shift, "F12"],
        altKeys: [alt, "F7"],
        searchExtra: "Shift+F12 Alt+F7 references",
      },
    ],
  },
  {
    title: "File tree",
    rows: [
      { id: "tree-open", label: "Open", keys: ["↵"], searchExtra: "enter file" },
      { id: "tree-rename", label: "Rename", keys: ["F2"], searchExtra: "file" },
      { id: "tree-duplicate", label: "Duplicate", keys: [mod, "D"], searchExtra: "file" },
      { id: "tree-cut", label: "Cut", keys: [mod, "X"], searchExtra: "move file" },
      { id: "tree-copy", label: "Copy", keys: [mod, "C"], searchExtra: "file" },
      { id: "tree-paste", label: "Paste", keys: [mod, "V"], searchExtra: "file" },
      { id: "tree-copy-path", label: "Copy path", keys: [mod, alt, "C"] },
      { id: "tree-copy-relative-path", label: "Copy relative path", keys: [mod, alt, shift, "C"] },
      { id: "tree-delete", label: "Delete", keys: [mod, "⌫"], searchExtra: "trash backspace file" },
    ],
  },
  {
    title: "Changes",
    rows: [
      {
        id: "git-commit",
        label: "Commit",
        description: "From the commit message",
        keys: [mod, "↵"],
        searchExtra: "git enter",
      },
      { id: "git-commit-push", label: "Commit and push", keys: [mod, shift, "↵"], searchExtra: "git enter" },
      { id: "pr-file", label: "Previous or next file", description: "In a pull request", keys: ["["], altKeys: ["]"] },
      { id: "comment-send", label: "Send a comment", keys: [mod, "↵"], searchExtra: "pull request review reply enter" },
    ],
  },
];
