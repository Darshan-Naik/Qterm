import { ArrowDown, ArrowUp } from "lucide-react";
import { CountedButton } from "./CountedButton";

export function GitActionRow({
  ahead,
  behind,
  canPush,
  canPublish,
  busy,
  onPull,
  onPush,
}: {
  ahead: number;
  behind: number;
  canPush: boolean;
  /** The branch isn't on the remote yet, so a push publishes it. */
  canPublish: boolean;
  busy: string | null;
  onPull: () => void;
  onPush: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center">
      <CountedButton
        label={behind > 0 ? `Pull ${behind}` : "Pull"}
        count={behind}
        busy={busy === "pull"}
        disabled={!!busy}
        onClick={onPull}
      >
        <ArrowDown />
      </CountedButton>
      <CountedButton
        label={canPublish ? "Publish branch" : ahead > 0 ? `Push ${ahead}` : "Push"}
        count={ahead}
        busy={busy === "push"}
        disabled={!!busy || !canPush}
        onClick={onPush}
      >
        <ArrowUp />
      </CountedButton>
    </div>
  );
}
