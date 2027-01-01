import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { closeRowMenu, useRowMenu, type RowKind } from "./rowMenu";

/** The one menu of a kind of row (see rowMenu). `children` draws it for the row it is open on. */
export function SharedRowMenu({
  kind,
  gone,
  onClosed,
  children,
}: {
  kind: RowKind;
  /** Its row went away meanwhile (archived, deleted): the menu goes too. */
  gone: (id: string) => boolean;
  /** After it closes: where a dialog or a field it opened takes the focus. */
  onClosed?: () => void;
  children: (id: string) => ReactNode;
}) {
  const menu = useRowMenu(kind);
  const triggerRef = useRef<HTMLSpanElement>(null);
  // Kept while it fades out.
  const lastId = useRef("");
  if (menu) lastId.current = menu.id;
  const isGone = !!menu && gone(menu.id);

  useLayoutEffect(() => {
    if (!menu) return;
    if (isGone) {
      closeRowMenu();
      return;
    }
    dismissExclusiveMenus();
    // Opens where the row was clicked: a context menu is placed by its event.
    triggerRef.current?.dispatchEvent(
      new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: menu.x, clientY: menu.y })
    );
  }, [menu, isGone]);

  if (isGone) return null;
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (!open) closeRowMenu();
      }}
    >
      <ContextMenuTrigger asChild>
        <span ref={triggerRef} aria-hidden className="pointer-events-none fixed size-0" />
      </ContextMenuTrigger>
      <ContextMenuContent
        className="min-w-[13.5rem]"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed?.();
        }}
      >
        {children(lastId.current)}
      </ContextMenuContent>
    </ContextMenu>
  );
}
