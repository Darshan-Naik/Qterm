import { useEffect, useState } from "react";
import { GetAccountProfile } from "../../../wailsjs/go/main/App";
import { readDeviceJSON, writeDeviceJSON } from "@/lib/deviceStore";
import { firstName } from "./newChatMemory";

const NAME_KEY = "qterm.newChat.name";

/**
 * The account's first name (the OS user's full name until one is set),
 * shown from the last answer and refreshed behind it.
 */
export function useFirstName(): string {
  const [name, setName] = useState(() => readDeviceJSON<string>(NAME_KEY, ""));
  useEffect(() => {
    let cancelled = false;
    void GetAccountProfile()
      .then((profile) => {
        const next = firstName(profile?.name);
        if (cancelled) return;
        setName(next);
        writeDeviceJSON(NAME_KEY, next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return name;
}
