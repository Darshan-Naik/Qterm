import { SETTINGS } from "@/features/settings/settingsCatalog";
import { PillSelect } from "@/features/settings/ui/PillSelect";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { machineOfPath } from "@/lib/machineNames";
import { WORKTREE_INACTIVE_DAYS_DEFAULT } from "@/store/defaults";
import { LastCleanupLine } from "./LastCleanupLine";
import { useWorktreeRules } from "./useWorktreeRules";
import { matching, type ReviewedWorktree } from "./worktreeReview";
import { WorktreeRuleRow } from "./WorktreeRuleRow";

const DAYS = [7, 14, 30, 60, 90];

/** Which worktrees the app removes by itself. */
export function WorktreeRules({
  worktrees,
  onShow,
}: {
  /** Undefined until they are known. */
  worktrees?: readonly ReviewedWorktree[];
  onShow: (paths: readonly string[]) => void;
}) {
  const { rules, last, save } = useWorktreeRules();
  const days = rules.inactiveDays || WORKTREE_INACTIVE_DAYS_DEFAULT;
  // An agent may have set another number.
  const options = [...new Set([...DAYS, days])].sort((a, b) => a - b);

  return (
    <div className="flex flex-col gap-2">
      <SettingsGroup title="Automatic">
        <WorktreeRuleRow
          setting={SETTINGS.removeMergedWorktrees}
          on={rules.merged}
          matches={worktrees && matching(worktrees, "merged", machineOfPath)}
          onChange={(merged) => void save({ merged })}
          onShow={onShow}
        />
        <WorktreeRuleRow
          setting={SETTINGS.removeUnchangedWorktrees}
          on={rules.unchanged}
          matches={worktrees && matching(worktrees, "unchanged", machineOfPath)}
          onChange={(unchanged) => void save({ unchanged })}
          onShow={onShow}
        />
        <WorktreeRuleRow
          setting={SETTINGS.removeUnusedWorktrees}
          on={rules.inactiveDays > 0}
          matches={worktrees && matching(worktrees, "inactive", machineOfPath)}
          onChange={(on) => void save({ inactiveDays: on ? WORKTREE_INACTIVE_DAYS_DEFAULT : 0 })}
          onShow={onShow}
        >
          {rules.inactiveDays > 0 ? (
            <PillSelect
              controlSize="sm"
              value={String(days)}
              options={options.map((n) => ({ value: String(n), label: `${n} days` }))}
              onChange={(n) => void save({ inactiveDays: Number(n) })}
            />
          ) : (
            <span className="text-meta text-muted-foreground">{days} days</span>
          )}
        </WorktreeRuleRow>
      </SettingsGroup>
      <div className="space-y-0.5 px-1 text-xs leading-relaxed text-muted-foreground">
        <p>
          Branches are kept. Anything with unsaved work, its own ignored files or an open session stays, and so does what was used in the last
          day.
        </p>
        {last ? <LastCleanupLine last={last} /> : null}
      </div>
    </div>
  );
}
