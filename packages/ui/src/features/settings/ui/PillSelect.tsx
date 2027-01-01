import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

export function PillSelect({
  value,
  onChange,
  options,
  className,
  controlSize = "default",
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  controlSize?: "sm" | "default" | "lg";
}) {
  return (
    <NativeSelect
      value={value}
      onChange={(e) => onChange(e.target.value)}
      controlSize={controlSize}
      wrapperClassName={cn("w-auto shrink-0", className)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </NativeSelect>
  );
}
