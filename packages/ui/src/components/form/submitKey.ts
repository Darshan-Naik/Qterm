import type { KeyboardEvent } from "react";

/** ⌘Enter from anywhere in a dialog's form. A prompt field in it takes its own first, and says so. */
export function onSubmitKey(submit: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.defaultPrevented) return;
    e.preventDefault();
    submit();
  };
}
