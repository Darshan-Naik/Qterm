import { useEffect, useState } from "react";
import { isRootDark, subscribeRootAttrs } from "@/lib/rootAttrs";

/** Whether the app is in a dark theme, kept current. */
export function useIsDark(): boolean {
  const [dark, setDark] = useState(() => isRootDark());
  useEffect(() => subscribeRootAttrs(() => setDark(isRootDark())), []);
  return dark;
}
