import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAppExtensions } from "@/features/extensions";
import { extensionShortcutBound } from "@/features/extensions/extensionShortcuts";
import { fuzzyMatches } from "@/lib/fuzzy";
import {
  effectiveChords,
  formatChords,
  SHORTCUT_GROUPS,
  SHORTCUT_META,
  type ShortcutGroup,
} from "@/lib/shortcuts";
import { formatShortcutKey } from "@/lib/shortcutLabel";
import { resetAllKeybindings, useUI } from "@/store/ui";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { BotsHotkeyRow } from "./BotsHotkeyRow";
import { ComposerShortcutRows } from "./ComposerShortcutRows";
import { GlobalHotkeyRow } from "./GlobalHotkeyRow";
import { QuickEntryHotkeyRow } from "./QuickEntryHotkeyRow";
import { ShortcutRow } from "./ShortcutRow";

type InfoRow = {
  id: string;
  label: string;
  description?: string;
  keys: string[];
  altKeys?: string[];
  searchExtra?: string;
};

const INDEX_ROWS: Partial<Record<ShortcutGroup, InfoRow[]>> = {
  Project: [
    {
      id: "project-by-index",
      label: "Switch to project 1–9",
      description: "Jump to a project by its sidebar position",
      keys: [formatShortcutKey("mod"), "1–9"],
      searchExtra: "cmd 1 2 3 4 5 6 7 8 9 index",
    },
  ],
  Terminal: [
    {
      id: "session-by-index",
      label: "Switch to session 1–9",
      description: "Jump to a session in the active project by position",
      keys: [formatShortcutKey("mod"), formatShortcutKey("alt"), "1–9"],
      searchExtra: "cmd alt opt 1 2 3 4 5 6 7 8 9 index",
    },
  ],
};

const mod = formatShortcutKey("mod");
const alt = formatShortcutKey("alt");
const shift = formatShortcutKey("shift");

const EDITOR_ROWS: InfoRow[] = [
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
];

const SYSTEM_SEARCH = {
  global: "show hide window visor global hotkey ctrl grave backquote",
  quickEntry: "quick entry launcher prompt global alt space option",
  bots: "show hide bots overlay bubbles floating global alt shift b option",
  composer: "chat box composer send queue retract undo stop suggestion tab recall history esc enter",
};

function parseKeybindingDisplay(raw: string): string[] {
  return raw
    .split("+")
    .map((part) => {
      const p = part.trim();
      const low = p.toLowerCase();
      if (low === "mod" || low === "cmdorctrl" || low === "cmd" || low === "meta") return formatShortcutKey("mod");
      if (low === "alt" || low === "opt" || low === "option") return formatShortcutKey("alt");
      if (low === "shift") return formatShortcutKey("shift");
      if (low === "ctrl" || low === "control") return formatShortcutKey("ctrl");
      return p.length === 1 ? p.toUpperCase() : p;
    })
    .filter(Boolean);
}

export function ShortcutsPage() {
  const keybindings = useUI((s) => s.keybindings);
  const extensions = useAppExtensions();
  const [query, setQuery] = useState("");
  const hasCustom = Object.keys(keybindings).length > 0;
  const q = query.trim();

  const showGlobal = !q || fuzzyMatches(q, SYSTEM_SEARCH.global);
  const showQuickEntry = !q || fuzzyMatches(q, SYSTEM_SEARCH.quickEntry);
  const showBots = !q || fuzzyMatches(q, SYSTEM_SEARCH.bots);
  const showComposer = !q || fuzzyMatches(q, SYSTEM_SEARCH.composer);
  const showSystem = showGlobal || showQuickEntry || showBots;

  const filteredGroups = useMemo(() => {
    return SHORTCUT_GROUPS.map((group) => {
      const items = SHORTCUT_META.filter((s) => {
        if (s.group !== group) return false;
        if (!q) return true;
        const formatted = formatChords(effectiveChords(s.id, keybindings));
        const haystack = [s.label, s.description || "", formatted, group].join(" ");
        return fuzzyMatches(q, haystack);
      });
      const infoRows = (INDEX_ROWS[group] || []).filter((row) => {
        if (!q) return true;
        const haystack = [row.label, row.description || "", row.keys.join(""), row.searchExtra || "", group].join(" ");
        return fuzzyMatches(q, haystack);
      });
      return { group, items, infoRows };
    }).filter((g) => g.items.length > 0 || g.infoRows.length > 0);
  }, [keybindings, q]);

  const filteredEditorRows = useMemo(() => {
    if (!q) return EDITOR_ROWS;
    return EDITOR_ROWS.filter((row) => {
      const haystack = [
        row.label,
        row.description || "",
        row.keys.join(""),
        row.altKeys?.join("") || "",
        row.searchExtra || "",
        "Editor",
      ].join(" ");
      return fuzzyMatches(q, haystack);
    });
  }, [q]);

  const extensionGroups = useMemo(() => {
    return extensions
      .filter((ext) => ext.enabled)
      .map((ext) => {
        const rows: InfoRow[] = (ext.contributes?.commands || [])
          .filter((cmd) => Boolean(cmd.keybinding))
          .map((cmd) => ({
            id: `ext:${ext.id}:${cmd.id}`,
            label: cmd.title,
            keys: parseKeybindingDisplay(cmd.keybinding!),
            description: extensionShortcutBound(ext.id, cmd.id) ? undefined : "Off: the app already uses this",
            searchExtra: `${cmd.keybinding} ${ext.name} extension`,
          }))
          .filter((row) => {
            if (!q) return true;
            const haystack = [row.label, row.keys.join(""), row.searchExtra || ""].join(" ");
            return fuzzyMatches(q, haystack);
          });
        return { id: ext.id, title: ext.name, rows };
      })
      .filter((g) => g.rows.length > 0);
    // keybindings: an app rebind can free or take an extension's key.
  }, [extensions, keybindings, q]);

  const anyVisible =
    showSystem ||
    showComposer ||
    filteredGroups.length > 0 ||
    filteredEditorRows.length > 0 ||
    extensionGroups.length > 0;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-4">
        <h1 className="text-[18px] font-medium tracking-tight">Keyboard shortcuts</h1>
        {hasCustom && (
          <button
            type="button"
            className="shrink-0 text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            onClick={() => void resetAllKeybindings()}
          >
            Reset all
          </button>
        )}
      </div>

      <div className="relative mb-6">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.preventDefault();
              e.stopPropagation();
              setQuery("");
            }
          }}
          placeholder="Search by action or keys…"
          className="h-8 pl-8 pr-8 text-[13px]"
        />
        {query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="absolute right-2 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      {!anyVisible ? (
        <p className="rounded-md border border-dashed border-border/60 px-3 py-6 text-center text-[12px] text-muted-foreground">
          No shortcuts match “{query}”.
        </p>
      ) : (
        <>
          {showSystem ? (
            <div className="mb-6">
              <SectionLabel>System</SectionLabel>
              <SettingCard>
                {showGlobal ? <GlobalHotkeyRow /> : null}
                {showQuickEntry ? <QuickEntryHotkeyRow /> : null}
                {showBots ? <BotsHotkeyRow /> : null}
              </SettingCard>
            </div>
          ) : null}

          {filteredGroups.map(({ group, items, infoRows }) => (
            <div key={group} className="mb-6">
              <SectionLabel>{group}</SectionLabel>
              <SettingCard>
                {items.map((s) => (
                  <ShortcutRow key={s.id} id={s.id} label={s.label} description={s.description} />
                ))}
                {infoRows.map((row) => (
                  <DisplayShortcutRow key={row.id} row={row} />
                ))}
              </SettingCard>
            </div>
          ))}

          {showComposer ? (
            <div className="mb-6">
              <SectionLabel>Chat box</SectionLabel>
              <SettingCard>
                <ComposerShortcutRows />
              </SettingCard>
            </div>
          ) : null}

          {filteredEditorRows.length > 0 ? (
            <div className="mb-6">
              <SectionLabel>Editor</SectionLabel>
              <SettingCard>
                {filteredEditorRows.map((row) => (
                  <DisplayShortcutRow key={row.id} row={row} />
                ))}
              </SettingCard>
            </div>
          ) : null}

          {extensionGroups.map((ext) => (
            <div key={ext.id} className="mb-6 last:mb-0">
              <SectionLabel>{ext.title}</SectionLabel>
              <SettingCard>
                {ext.rows.map((row) => (
                  <DisplayShortcutRow key={row.id} row={row} />
                ))}
              </SettingCard>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function DisplayShortcutRow({ row }: { row: InfoRow }) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium leading-snug">{row.label}</div>
        {row.description ? (
          <div className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{row.description}</div>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1 whitespace-nowrap">
        <KeyPillGroup keys={row.keys} />
        {row.altKeys ? (
          <>
            <span className="px-0.5 text-[10px] font-medium text-muted-foreground/80">or</span>
            <KeyPillGroup keys={row.altKeys} />
          </>
        ) : null}
      </div>
    </div>
  );
}

function KeyPillGroup({ keys }: { keys: string[] }) {
  return (
    <span className="inline-flex items-center gap-0.75">
      {keys.map((key, i) => (
        <kbd
          key={i}
          className="inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-md border border-border/80 bg-secondary px-1.5 font-sans text-[12px] font-medium leading-none text-foreground/90 shadow-[0_1px_0_0_var(--border)]"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}
