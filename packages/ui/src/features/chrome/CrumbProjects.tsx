import { useMemo } from "react";
import { Home } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { projectsInOrder } from "@/features/sidebar/projectBuckets";
import { fuzzySearch, type FuzzyKey } from "@/lib/fuzzy";
import { isMachineHome } from "@/lib/machineNames";
import { goToProject } from "@/lib/goToProject";
import { DEFAULT_SCOPE, isUnbound } from "@/lib/sessions";
import { useUI, type ProjectInfo } from "@/store/ui";
import { CrumbEmpty } from "./CrumbEmpty";
import { CrumbItem } from "./CrumbItem";

const KEYS: readonly FuzzyKey<ProjectInfo>[] = [{ text: (p) => p.name }, { text: (p) => p.path, weight: 0.5 }];
const HOME: ProjectInfo = { id: DEFAULT_SCOPE, name: "Home", path: "" };

/** Every project as the sidebar orders them, or one group's. */
export function CrumbProjects({
  query,
  groupId,
  currentId,
  onPicked,
}: {
  query: string;
  groupId?: string;
  currentId: string | undefined;
  onPicked: () => void;
}) {
  const projects = useUI((s) => s.projects);
  const groups = useUI((s) => s.projectGroups);
  const listed = useMemo(() => {
    const ordered = projectsInOrder(projects, groups);
    if (!groupId) return [HOME, ...ordered];
    // Under its machine's name, a Home needn't say whose it is.
    return ordered
      .filter((p) => p.groupId === groupId)
      .map((p) => (isMachineHome(p.id) ? { ...p, name: "Home" } : p));
  }, [projects, groups, groupId]);
  const hits = useMemo(() => fuzzySearch(query, listed, { keys: KEYS }), [query, listed]);

  if (hits.length === 0) return <CrumbEmpty>No matching projects</CrumbEmpty>;
  return hits.map(({ item, indexes }) => (
    <CrumbItem
      key={item.id}
      id={item.id}
      name={item.name}
      indexes={indexes[0]}
      icon={
        item === HOME || isMachineHome(item.id) ? (
          <Home className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        ) : (
          <ProjectDot color={item.color} className="size-2.5 rounded-[3px]" />
        )
      }
      current={item === HOME ? !currentId || isUnbound(currentId) : item.id === currentId}
      onPick={() => {
        onPicked();
        void goToProject(item.id);
      }}
    />
  ));
}
