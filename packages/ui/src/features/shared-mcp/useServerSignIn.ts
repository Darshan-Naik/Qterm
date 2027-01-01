import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { signInEnd } from "./serverLines";
import { startServerSignIn, type SharedServer } from "./sharedServers";

export type ServerSignInRun = {
  /** The page to sign in on, while that is waited for; "" otherwise. */
  page: string;
  starting: boolean;
  start: () => Promise<void>;
  cancel: () => void;
};

/** A sign-in to a server in the browser: under way until the app says it is signed in. */
export function useServerSignIn(machineId: string, server: SharedServer): ServerSignInRun {
  const [page, setPage] = useState("");
  const [starting, setStarting] = useState(false);
  // How it stood before. One that was signed in already is done once it was asked again.
  const before = useRef({ signedIn: false, checkedAt: 0 });
  const { name, status, detail, signedIn, checkedAt } = server;

  useEffect(() => {
    if (!page) return;
    const end = signInEnd(before.current, { status, detail, signedIn, checkedAt });
    if (!end) return;
    setPage("");
    if (end === "failed") toast.error(`Couldn't sign in to ${name}`, { description: detail });
  }, [page, name, status, detail, signedIn, checkedAt]);

  const start = async () => {
    before.current = { signedIn, checkedAt };
    setStarting(true);
    try {
      const { url } = await startServerSignIn(machineId, server.id);
      // The address is the server's word: only a web page is opened.
      if (!/^https?:\/\//i.test(url)) throw new Error("The server gave no page to sign in on.");
      setPage(url);
      BrowserOpenURL(url);
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't start the sign-in"));
    } finally {
      setStarting(false);
    }
  };

  return { page, starting, start, cancel: () => setPage("") };
}
