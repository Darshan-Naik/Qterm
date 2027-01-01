import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";

/** A button with how many commits it is about on its corner. */
export function CountedButton({
  label,
  count,
  busy,
  disabled,
  onClick,
  children,
}: {
  label: string;
  count: number;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <IconButton size="md" label={label} disabled={disabled} onClick={onClick} className="relative [&_svg]:size-3.5">
      {busy ? <Loader2 className="animate-spin" /> : children}
      {!busy && count > 0 ? (
        <span className="absolute right-0.5 top-0.5 text-tiny leading-none tabular-nums text-foreground">{count}</span>
      ) : null}
    </IconButton>
  );
}
