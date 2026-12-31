import { AlertCircle, Ban, Check, MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { INSPECTOR_VIEWS, type InspectorView } from "./InspectorTabs";

type InspectorMenuProps = {
  view: InspectorView;
  errors: Record<InspectorView, number>;
  /** The tabs don't fit either. */
  withViews: boolean;
  errorsOnly: boolean;
  /** What "Errors only" would keep. */
  problems: number;
  onView: (view: InspectorView) => void;
  onErrorsOnly: () => void;
  onClear: () => void;
};

/** The inspector's controls while it is too narrow for them. */
export function InspectorMenu({
  view,
  errors,
  withViews,
  errorsOnly,
  problems,
  onView,
  onErrorsOnly,
  onClear,
}: InspectorMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          label="Inspector options"
          className={errorsOnly ? "bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary" : undefined}
        >
          <MoreHorizontal />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {withViews ? (
          <>
            {INSPECTOR_VIEWS.map(({ id, label, icon: Icon }) => (
              <DropdownMenuItem key={id} onSelect={() => onView(id)}>
                <Icon className="size-3.5" />
                <span className="flex-1">{label}</span>
                {errors[id] > 0 ? (
                  <span className="text-meta tabular-nums text-status-error">{errors[id]}</span>
                ) : null}
                {view === id ? <Check className="size-3.5" /> : null}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            onErrorsOnly();
          }}
        >
          <AlertCircle className="size-3.5" />
          <span className="flex-1">Errors only{problems > 0 ? ` (${problems})` : ""}</span>
          {errorsOnly ? <Check className="size-3.5" /> : null}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onClear}>
          <Ban className="size-3.5" />
          {view === "network" ? "Clear network log" : "Clear console"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
