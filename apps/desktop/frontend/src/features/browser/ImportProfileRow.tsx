import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ExternalBrowserProfile } from "./browserExtrasApi";

export type ImportKind = "cookies" | "history" | "passwords";

type ImportProfileRowProps = {
  profile: ExternalBrowserProfile;
  /** What is being copied from this profile now. */
  busy: ImportKind | null;
  disabled: boolean;
  onImport: (kind: ImportKind) => void;
};

/** One profile of another browser, and what can be copied from it. */
export function ImportProfileRow({ profile, busy, disabled, onImport }: ImportProfileRowProps) {
  const kinds: [ImportKind, string, boolean | undefined][] = [
    ["cookies", "Sign-ins", profile.hasCookies],
    ["history", "History", profile.hasHistory],
    ["passwords", "Passwords", profile.hasPasswords],
  ];
  return (
    <li className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/40 px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{profile.name}</span>
          <span className="shrink-0 rounded-md bg-muted px-1.5 py-px text-micro text-muted-foreground">
            {profile.browserName}
          </span>
        </div>
        {profile.email ? <div className="truncate text-xs text-muted-foreground">{profile.email}</div> : null}
      </div>
      {kinds.map(([kind, label, has]) =>
        has ? (
          <Button key={kind} size="sm" variant="outline" disabled={disabled} onClick={() => onImport(kind)}>
            {busy === kind ? <Loader2 className="size-3.5 animate-spin" /> : null}
            {label}
          </Button>
        ) : null
      )}
    </li>
  );
}
