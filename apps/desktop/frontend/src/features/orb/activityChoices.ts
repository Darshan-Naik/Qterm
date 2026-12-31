import { useMemo } from "react";
import { useActiveExtensions } from "@/features/extensions/store";
import type { ActivityStyle } from "@/store/defaults";
import { useActivityLook } from "./activityLook";

export type ActivityChoice = { value: ActivityStyle; label: string; hint: string };

const BUILTIN: ActivityChoice[] = [
  { value: "orbs", label: "Orbs", hint: "Dots that move with what the agent is doing." },
  { value: "loaders", label: "Loaders", hint: "Simple rings for the same states." },
];

/** Every way of drawing activity there is to pick, and the one drawn now. */
export function useActivityChoices(): { current: ActivityStyle; choices: ActivityChoice[] } {
  const { style } = useActivityLook();
  const extensions = useActiveExtensions();
  return useMemo(() => {
    const choices = [
      ...BUILTIN,
      ...extensions.flatMap((ext): ActivityChoice[] =>
        ext.contributes?.orbs ? [{ value: `extension:${ext.id}`, label: ext.contributes.orbs.label || ext.name, hint: `From ${ext.name}.` }] : [],
      ),
    ];
    // An extension that is off keeps its pick, and the orbs are drawn.
    return { current: choices.some((c) => c.value === style) ? style : "orbs", choices };
  }, [style, extensions]);
}
