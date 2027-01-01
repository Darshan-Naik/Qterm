import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CHIP_LOOK } from "./chipLook";
import type { PromptTokenKind } from "./tokens";

export type ChipFaceProps = {
  kind: PromptTokenKind;
  label: string;
  /** In place of the kind's own icon; pass null to omit it. */
  icon?: ReactNode;
  /** The project it belongs to; colours its icon. */
  color?: string;
};

/** No box around it: a chip is part of the sentence it is in. */
export function chipClass(kind: PromptTokenKind, className?: string): string {
  return cn(
    "inline-flex max-w-[16rem] items-center gap-1 align-bottom font-medium",
    CHIP_LOOK[kind].tone,
    className
  );
}

/** What a chip shows: its icon and its words. */
export function ChipFace({ kind, label, icon, color }: ChipFaceProps) {
  const { Icon } = CHIP_LOOK[kind];
  return (
    <>
      {icon === undefined ? <Icon className="size-3 shrink-0" style={color ? { color } : undefined} aria-hidden /> : icon}
      {/* Said here too: a button around it has a weight of its own. */}
      <span className="truncate font-medium">{label}</span>
    </>
  );
}
