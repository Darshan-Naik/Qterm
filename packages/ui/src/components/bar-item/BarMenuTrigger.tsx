import { useRef, type ComponentProps } from "react";
import { DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type BarMenuTriggerProps = ComponentProps<typeof DropdownMenuTrigger> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * A bar item's menu button. Menus open on press by default, which would open
 * one at the start of every drag; this one opens on the click instead.
 */
export function BarMenuTrigger({ open, onOpenChange, onPointerDown, onClick, ...props }: BarMenuTriggerProps) {
  // The press on an open menu's button already closes it as a press outside.
  const pressedOpen = useRef(false);
  return (
    <DropdownMenuTrigger
      {...props}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        pressedOpen.current = open;
        // The menu leaves a prevented press alone.
        e.preventDefault();
      }}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented && !pressedOpen.current) onOpenChange(true);
        pressedOpen.current = false;
      }}
    />
  );
}
