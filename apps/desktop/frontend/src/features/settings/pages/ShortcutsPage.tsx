import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useAppExtensions } from "@/features/extensions";
import { extensionShortcutBound } from "@/features/extensions/extensionShortcuts";
import { fuzzyMatches } from "@/lib/fuzzy";
import {
  effectiveChords,
  formatChord,
  formatChords,
  SHORTCUT_GROUPS,
  SHORTCUT_META,
} from "@/lib/shortcuts";
import { formatShortcutKey } from "@/lib/shortcutLabel";
import { resetAllKeybindings, useUI } from "@/store/ui";
import { FIXED_GROUPS, GROUP_ROWS, type InfoRow } from "../fixedShortcuts";
import { SYSTEM_HOTKEY_ROWS, useSystemHotkeys } from "../systemHotkeys";
import { SectionLabel } from "../ui/SectionLabel";
import { SettingCard } from "../ui/SettingCard";
import { ComposerShortcutRows } from "./ComposerShortcutRows";
import { ShortcutRow } from "./ShortcutRow";
import { SystemHotkeyRow } from "./SystemHotkeyRow";

const rowMatches = (row: InfoRow, group: string, q: string): boolean =>
  !q ||
  fuzzyMatches(
    q,
    [row.label, row.description, row.keys.join(""), row.altKeys?.join(""), row.searchExtra, group].filter(Boolean).join(" ")
  );

const COMPOSER_SEARCH = "chat box composer send queue retract undo stop suggestion tab recall history esc enter";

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

  const systemHotkeys = useSystemHotkeys();
  const systemRows = SYSTEM_HOTKEY_ROWS.flatMap((row) => {
    const hotkey = systemHotkeys.find((h) => h.id === row.id);
    if (!hotkey) return [];
    const keys = hotkey.chord ? formatChord(hotkey.chord) : "off";
    return !q || fuzzyMatches(q, `${row.label} ${row.search} ${keys}`) ? [{ row, hotkey }] : [];
  });
  const showComposer = !q || fuzzyMatches(q, COMPOSER_SEARCH);

  const filteredGroups = useMemo(() => {
    return SHORTCUT_GROUPS.map((group) => {
      const items = SHORTCUT_META.filter((s) => {
        if (s.group !== group) return false;
        if (!q) return true;
        const formatted = formatChords(effectiveChords(s.id, keybindings));
        const haystack = [s.label, s.description || "", formatted, group].join(" ");
        return fuzzyMatches(q, haystack);
      });
      const infoRows = (GROUP_ROWS[group] ?? []).filter((row) => rowMatches(row, group, q));
      return { group, items, infoRows };
    }).filter((g) => g.items.length > 0 || g.infoRows.length > 0);
  }, [keybindings, q]);

  const fixedGroups = useMemo(
    () =>
      FIXED_GROUPS.map(({ title, rows }) => ({ title, rows: rows.filter((row) => rowMatches(row, title, q)) })).filter(
        ({ rows }) => rows.length > 0
      ),
    [q]
  );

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
          .filter((row) => rowMatches(row, ext.name, q));
        return { id: ext.id, title: ext.name, rows };
      })
      .filter((g) => g.rows.length > 0);
    // keybindings: an app rebind can free or take an extension's key.
  }, [extensions, keybindings, q]);

  const anyVisible =
    systemRows.length > 0 ||
    showComposer ||
    filteredGroups.length > 0 ||
    fixedGroups.length > 0 ||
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
          {systemRows.length > 0 ? (
            <div className="mb-6">
              <SectionLabel>From any app</SectionLabel>
              <SettingCard>
                {systemRows.map(({ row, hotkey }) => (
                  <SystemHotkeyRow key={row.id} hotkey={hotkey} label={row.label} description={row.description} />
                ))}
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

          {fixedGroups.map(({ title, rows }) => (
            <div key={title} className="mb-6">
              <SectionLabel>{title}</SectionLabel>
              <SettingCard>
                {rows.map((row) => (
                  <DisplayShortcutRow key={row.id} row={row} />
                ))}
              </SettingCard>
            </div>
          ))}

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
