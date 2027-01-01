import { useLayoutEffect } from "react";

/** Clears the page background so a floating window shows only what it draws. */
export function useTransparentWindow() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.transparent = "";
    return () => {
      delete root.dataset.transparent;
    };
  }, []);
}
