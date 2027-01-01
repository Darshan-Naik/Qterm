import { toast } from "sonner";
import {
  AgentOrb,
  LOOK_COMMAND,
  LOOK_COMPACTING,
  LOOK_DONE,
  LOOK_SEARCHING,
  LOOK_THINKING,
  LOOK_WAITING,
  LOOK_WORKING,
  saveActivityStyle,
  type AgentOrbLook,
} from "@/features/orb";
import { useActivityChoices } from "@/features/orb/activityChoices";
import { errorMessage } from "@/lib/errorMessage";
import type { ActivityStyle } from "@/store/defaults";
import { DEFAULT_SCOPE, useUI } from "@/store/ui";
import { SETTINGS } from "../settingsCatalog";
import { PillSelect } from "../ui/PillSelect";
import { SettingRow } from "../ui/SettingRow";
import { SettingSegmented } from "../ui/SettingSegmented";

const PREVIEW: { look: AgentOrbLook; label: string }[] = [
  { look: LOOK_THINKING, label: "Working" },
  { look: LOOK_SEARCHING, label: "Searching" },
  { look: LOOK_COMMAND, label: "Running a command" },
  { look: LOOK_WORKING, label: "Agents in the background" },
  { look: LOOK_COMPACTING, label: "Compacting" },
  { look: LOOK_WAITING, label: "Needs you" },
  { look: LOOK_DONE, label: "Done" },
];

/** How activity is drawn, shown at work in the active project's colour as a session has it. */
export function ActivityRow() {
  const { current, choices } = useActivityChoices();
  const color = useUI((s) =>
    s.activeScope === DEFAULT_SCOPE ? undefined : s.projects.find((p) => p.id === s.activeScope)?.color,
  );
  const save = (style: ActivityStyle) =>
    saveActivityStyle(style).catch((e) => toast.error(errorMessage(e, "Couldn't save the setting")));

  return (
    <SettingRow
      setting={SETTINGS.activity}
      description={choices.find((c) => c.value === current)?.hint}
      control={
        <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
          <span className="flex items-center gap-2">
            {PREVIEW.map(({ look, label }) => (
              <span key={label} title={label} className="inline-flex">
                <AgentOrb look={look} size={18} color={color || "var(--color-status-running)"} label={label} />
              </span>
            ))}
          </span>
          {choices.length > 4 ? (
            <PillSelect value={current} options={choices} onChange={(style) => void save(style as ActivityStyle)} />
          ) : (
            <SettingSegmented setting={SETTINGS.activity} value={current} options={choices} onChange={saveActivityStyle} />
          )}
        </div>
      }
    />
  );
}
