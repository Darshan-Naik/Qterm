import { isUnbound } from "@/lib/sessions";
import type { SessionInfo } from "@/store/ui";

type Props = {
  session: SessionInfo;
  projectName?: string;
  branch?: string;
};

export function EnvironmentSection({ session, projectName, branch }: Props) {
  const rows: Array<{ label: string; value: string }> = [
    { label: "Name", value: session.name || "Untitled" },
    { label: "Agent", value: session.adapterId || session.agentCli || "None" },
    { label: "View", value: session.view === "chat" ? "Chat" : "Terminal" },
    {
      label: "Project",
      value: projectName || (isUnbound(session.projectId) ? "Home" : session.projectId || "None"),
    },
    { label: "Folder", value: session.cwd || "None" },
  ];
  if (branch) rows.push({ label: "Branch", value: branch });

  return (
    <dl className="space-y-1.5">
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[72px_1fr] gap-2 text-[12px]">
          <dt className="text-muted-foreground">{row.label}</dt>
          <dd className="truncate text-sidebar-foreground" title={row.value}>
            {row.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
