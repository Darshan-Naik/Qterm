import type { ComponentProps } from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitives.Root>) {
  return (
    <SwitchPrimitives.Root
      className={cn(
        // Off is a step of the text colour: a fixed grey sinks into the card
        // it sits on in one theme or another.
        "group/switch peer relative inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-foreground/18 transition-colors duration-(--motion-move) focus-ring disabled:cursor-not-allowed disabled:opacity-45 data-[state=checked]:bg-primary",
        className
      )}
      {...props}
    >
      {/* White in every theme, like the system's, and it leans toward where it
          is about to go while pressed. */}
      <SwitchPrimitives.Thumb className="pointer-events-none absolute left-0.5 h-4 w-4 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.35)] transition-[translate,width] duration-(--motion-move) ease-snappy group-active/switch:w-[19px] group-disabled/switch:w-4 data-[state=checked]:translate-x-4 group-active/switch:data-[state=checked]:translate-x-[13px]" />
    </SwitchPrimitives.Root>
  );
}
