import { toast } from "sonner";

/** Copies text and says so; `label` names what was copied. */
export function copyText(value: string, label: string) {
  void navigator.clipboard.writeText(value).then(
    () => toast.success(`${label} copied`),
    () => toast.error(`Couldn't copy ${label.toLowerCase()}`)
  );
}
