import type { ReactNode } from "react";

type NotchHeaderButtonProps = {
  label: string;
  onClick: () => void;
  children: ReactNode;
};

/** An icon button on the hub's top strip. */
export function NotchHeaderButton({ label, onClick, children }: NotchHeaderButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="flex size-6 cursor-pointer items-center justify-center rounded-md text-white/70 transition-colors hover:bg-white/12 hover:text-white"
    >
      {children}
    </button>
  );
}
