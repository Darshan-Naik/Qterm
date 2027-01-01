import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useActiveExtensions } from "@/features/extensions";
import { parseKeybinding } from "@/features/extensions/commandKeys";
import { extensionShortcutBound } from "@/features/extensions/extensionShortcuts";
import { confirm } from "@/lib/confirm";
import { fuzzyMatches } from "@/lib/fuzzy";
import { chordKeys, effectiveChords, formatChords, SHORTCUT_GROUPS, SHORTCUT_META } from "@/lib/shortcuts";
import { resetAllKeybindings, useUI } from "@/store/ui";
import { FIXED_GROUPS, GROUP_ROWS, type InfoRow } from "../shortcuts/fixedShortcuts";
import { FixedShortcutRow } from "../shortcuts/FixedShortcutRow";
import { ShortcutRow } from "../shortcuts/ShortcutRow";
import { SYSTEM_HOTKEYS, useSystemHotkeys } from "../shortcuts/systemHotkeys";
import { SystemHotkeyRow } from "../shortcuts/SystemHotkeyRow";
import type { ShortcutHolders } from "../shortcuts/takenChord";
import { SettingsGroup } from "../ui/SettingsGroup";
import { SettingsToolbar } from "../ui/SettingsToolbar";

/** Settings › Shortcuts: every key the app answers to, and new ones for those that can change. */
export function ShortcutsPage() {
  const keybindings = useUI((s) => s.keybindings);
  const snippets = useUI((s) => s.snippets);
  const extensions = useActiveExtensions();
  const system = useSystemHotkeys();
  const [query, setQuery] = useState("");
  const q = query.trim();
  const customized = Object.keys(keybindings).length;

  // Commands extensions gave keys to; changed in the extension's manifest rather than here.
  const commands = useMemo(
    () =>
      extensions.flatMap((ext) =>
        (ext.contributes?.commands ?? []).flatMap((cmd) => {
          const chord = cmd.keybinding ? parseKeybinding(cmd.keybinding) : null;
          return chord ? [{ ext, cmd, chord }] : [];
        }),
      ),
    [extensions],
  );

  const holders = useMemo<ShortcutHolders>(
    () => ({
      keybindings,
      system: system.flatMap(({ id, chord }) => (chord ? [{ label: SYSTEM_HOTKEYS[id]?.label ?? id, chord }] : [])),
      snippets: snippets.flatMap(({ name, chord }) => (chord ? [{ label: name || "Untitled snippet", chord }] : [])),
      extensions: commands.map(({ cmd, chord }) => ({ label: cmd.title, chord })),
    }),
    [keybindings, system, snippets, commands],
  );

  const matches = (...text: (string | undefined)[]) => !q || fuzzyMatches(q, text.filter(Boolean).join(" "));
  const matching = (rows: InfoRow[], group: string) =>
    rows.filter((r) => matches(r.label, r.description, r.keys.join(""), r.altKeys?.join(""), r.searchExtra, group));

  const systemRows = system.flatMap((hotkey) => {
    const setting = SYSTEM_HOTKEYS[hotkey.id];
    const keys = hotkey.chord ? formatChords([hotkey.chord]) : "off";
    return setting && matches(setting.label, setting.description, setting.terms?.join(" "), keys) ? [{ hotkey, setting }] : [];
  });
  const groups = SHORTCUT_GROUPS.map((group) => ({
    group,
    own: SHORTCUT_META.filter(
      (s) =>
        s.group === group &&
        matches(s.label, s.description, formatChords(effectiveChords(s.id, keybindings)), group),
    ),
    fixed: matching(GROUP_ROWS[group] ?? [], group),
  })).filter((g) => g.own.length + g.fixed.length > 0);
  const fixedGroups = FIXED_GROUPS.map(({ title, rows }) => ({ title, rows: matching(rows, title) })).filter((g) => g.rows.length);
  const extensionGroups = extensions
    .map((ext) => ({
      id: ext.id,
      title: ext.name,
      rows: matching(
        commands
          .filter((c) => c.ext === ext)
          .map(({ cmd, chord }) => ({
            id: `${ext.id}:${cmd.id}`,
            label: cmd.title,
            keys: chordKeys(chord),
            description: extensionShortcutBound(ext.id, cmd.id) ? undefined : "Off: the app already uses this",
          })),
        `${ext.name} extension`,
      ),
    }))
    .filter((g) => g.rows.length);

  const resetAll = async () => {
    const sure = await confirm({
      title: "Reset all shortcuts?",
      description: "Every shortcut goes back to its default keys.",
      confirmLabel: "Reset all",
      destructive: true,
    });
    if (sure) await resetAllKeybindings();
  };

  return (
    <>
      <SettingsToolbar search={{ value: query, onChange: setQuery, placeholder: "Search by action or keys" }}>
        {customized > 0 ? (
          <Button variant="ghost" onClick={() => void resetAll()}>
            Reset all ({customized})
          </Button>
        ) : null}
      </SettingsToolbar>

      {systemRows.length > 0 ? (
        <SettingsGroup title="From any app">
          {systemRows.map(({ hotkey, setting }) => (
            <SystemHotkeyRow key={hotkey.id} hotkey={hotkey} setting={setting} />
          ))}
        </SettingsGroup>
      ) : null}

      {groups.map(({ group, own, fixed }) => (
        <SettingsGroup key={group} title={group}>
          {own.map((s) => (
            <ShortcutRow key={s.id} id={s.id} label={s.label} description={s.description} holders={holders} />
          ))}
          {fixed.map((row) => (
            <FixedShortcutRow key={row.id} row={row} />
          ))}
        </SettingsGroup>
      ))}

      {[...fixedGroups, ...extensionGroups].map(({ title, rows }) => (
        <SettingsGroup key={title} title={title}>
          {rows.map((row) => (
            <FixedShortcutRow key={row.id} row={row} />
          ))}
        </SettingsGroup>
      ))}

      {systemRows.length + groups.length + fixedGroups.length + extensionGroups.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border/60 px-5 py-6 text-center text-xs text-muted-foreground">
          No shortcuts match “{q}”.
        </p>
      ) : null}
    </>
  );
}
