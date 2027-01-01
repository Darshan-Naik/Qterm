import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ClientFieldsProps = {
  id: string;
  secret: string;
  onChange: (next: { clientId: string } | { clientSecret: string }) => void;
};

/** The user's own OAuth client, which few servers need: most let the app register itself. */
export function ClientFields({ id, secret, onChange }: ClientFieldsProps) {
  const [had] = useState(!!id);
  const [shown, setShown] = useState(had);

  if (!shown) {
    return (
      <Button size="sm" type="button" variant="ghost" className="-ml-2.5 text-muted-foreground" onClick={() => setShown(true)}>
        <Plus />
        Add client ID
      </Button>
    );
  }
  return (
    <div role="group" aria-label="OAuth client" className="space-y-1.5">
      <span className="block text-xs font-medium text-muted-foreground">OAuth client</span>
      <div className="flex items-center gap-2">
        <Input
          value={id}
          onChange={(e) => onChange({ clientId: e.target.value })}
          placeholder="Client ID"
          aria-label="Client ID"
          autoComplete="off"
          autoFocus={!had}
          spellCheck={false}
          className="min-w-0 flex-1 font-mono"
        />
        <Input
          type="password"
          value={secret}
          onChange={(e) => onChange({ clientSecret: e.target.value })}
          placeholder={had ? "Secret, empty to keep it" : "Secret, if it has one"}
          aria-label="Client secret"
          autoComplete="off"
          className="min-w-0 flex-1 font-mono"
        />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        For servers that don’t let apps register, like GitHub. Create a client there with{" "}
        <span className="select-text font-mono text-meta">http://127.0.0.1/callback</span> as its redirect address.
      </p>
    </div>
  );
}
