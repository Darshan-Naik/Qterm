import { Puzzle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import type { ExternalBrowserProfile, ExternalExtension } from "./browserExtrasApi";
import { ExtensionIcon } from "./ExtensionIcon";
import { UnsupportedNote } from "./UnsupportedNote";

type ExternalExtensionsProps = {
  profile: ExternalBrowserProfile;
  /** null while they are looked for. */
  list: ExternalExtension[] | null;
  busy: boolean;
  onAdd: (ext: ExternalExtension) => void;
  onClose: () => void;
};

/** The extensions another browser's profile has, to add here. */
export function ExternalExtensions({ profile, list, busy, onAdd, onClose }: ExternalExtensionsProps) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-medium text-muted-foreground">
          In {profile.browserName} ({profile.name})
        </h3>
        <IconButton label="Hide" onClick={onClose}>
          <X />
        </IconButton>
      </div>
      {list === null ? (
        <p className="py-2 text-xs text-muted-foreground">Looking for extensions…</p>
      ) : list.length === 0 ? (
        <EmptyState look="inline" icon={Puzzle} title="No extensions in this profile" />
      ) : (
        <ul className="flex flex-col gap-1">
          {list.map((ext) => (
            <li key={ext.id} className="flex items-center gap-3 rounded-md px-3 py-1.5 hover:bg-hover">
              <ExtensionIcon src={ext.icon} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{ext.name}</div>
                <div className="truncate text-xs text-muted-foreground">{ext.description || ext.version}</div>
                <UnsupportedNote features={ext.unsupported} />
              </div>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onAdd(ext)}>
                {ext.installed ? "Update" : "Add"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
