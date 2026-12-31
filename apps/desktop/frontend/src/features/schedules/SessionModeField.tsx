import { Segmented } from "@/components/ui/segmented";

const OPTIONS = [
  { value: "same", label: "One session" },
  { value: "fresh", label: "Fresh each run" },
] as const;

type SessionModeFieldProps = {
  value: string;
  onChange: (value: string) => void;
  /** The session it goes on in, when there is one already. */
  sessionName?: string;
};

/** Whether runs share one session or each get their own. */
export function SessionModeField({ value, onChange, sessionName }: SessionModeFieldProps) {
  const fresh = value === "fresh";
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Segmented<"same" | "fresh"> label="Session" value={fresh ? "fresh" : "same"} options={OPTIONS} onChange={onChange} />
      <span className="text-meta leading-snug text-muted-foreground">
        {fresh
          ? "Runs know nothing of each other. The last run's session is archived."
          : sessionName
            ? `Continues in “${sessionName}”, so each run sees the ones before it.`
            : "Each run sees the ones before it, so it can report what changed."}
      </span>
    </div>
  );
}
