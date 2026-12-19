import { chordId, eventMatchesChord, resolveBindings } from "@/lib/shortcuts";
import { uiStore } from "@/store/ui";
import { bindCommandKeys, type BoundCommand } from "./commandKeys";
import { executeExtensionCommand } from "./commands";
import { getExtensions } from "./store";
import type { ExtensionCommand, ExtensionInfo } from "./types";

type Target = { ext: ExtensionInfo; cmd: ExtensionCommand };

// Rebuilt only when the extensions or the user's keybindings change.
let cached: { exts: ExtensionInfo[]; keys: unknown; bound: BoundCommand<Target>[] } | null = null;

function boundCommands(): BoundCommand<Target>[] {
  const exts = getExtensions();
  const keys = uiStore.get().keybindings;
  if (cached && cached.exts === exts && cached.keys === keys) return cached.bound;
  const appChords = Object.values(resolveBindings(keys)).flat();
  const wanted = exts
    .filter((ext) => ext.enabled)
    .flatMap((ext) =>
      (ext.contributes?.commands || []).map((cmd) => ({ keybinding: cmd.keybinding, target: { ext, cmd } }))
    );
  const bound = bindCommandKeys(wanted, appChords, chordId);
  cached = { exts, keys, bound };
  return bound;
}

function match(e: KeyboardEvent): Target | null {
  for (const b of boundCommands()) if (eventMatchesChord(e, b.chord)) return b.target;
  return null;
}

/** True when an extension command owns this key (so the terminal leaves it). */
export function isExtensionShortcut(e: KeyboardEvent): boolean {
  return match(e) !== null;
}

/** Runs the extension command bound to this key, if any. */
export function handleExtensionShortcut(e: KeyboardEvent): boolean {
  const hit = match(e);
  if (!hit) return false;
  e.preventDefault();
  e.stopPropagation();
  void executeExtensionCommand(hit.ext, hit.cmd);
  return true;
}

/** Whether a command's keybinding got its key (the app's own come first). */
export function extensionShortcutBound(extensionId: string, commandId: string): boolean {
  return boundCommands().some((b) => b.target.ext.id === extensionId && b.target.cmd.id === commandId);
}
