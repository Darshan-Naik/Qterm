import type { ReactNode } from "react";
import { Puzzle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useAppExtensions } from "./store";

/**
 * Around each part of the app an extension draws or describes, so one that
 * throws costs that part and not the window. A reload of the extension tries
 * it again. `silent` leaves the part out where a note has no room.
 */
export function ExtensionBoundary({
  extensionId,
  silent,
  onError,
  children,
}: {
  extensionId: string;
  silent?: boolean;
  onError?: () => void;
  children: ReactNode;
}) {
  const ext = useAppExtensions().find((e) => e.id === extensionId);
  const name = ext?.name || extensionId;
  return (
    <ErrorBoundary
      name={`The ${name} extension`}
      resetKey={ext?.rev}
      onError={onError}
      fallback={
        silent
          ? undefined
          : (_error, retry) => (
              <div role="alert" className="flex items-center gap-2 px-3 py-2.5 text-[12px] text-muted-foreground">
                <Puzzle className="size-3.5 shrink-0" />
                <span className="min-w-0 flex-1">{name} stopped working</span>
                <Button size="sm" variant="outline" onClick={retry}>
                  Retry
                </Button>
              </div>
            )
      }
    >
      {children}
    </ErrorBoundary>
  );
}
