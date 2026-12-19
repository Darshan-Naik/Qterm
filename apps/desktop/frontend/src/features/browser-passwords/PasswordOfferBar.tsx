import { KeyRound, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { clearPasswordOffer, usePasswordOffer } from "./offersStore";
import { offerQuestion } from "./passwordsModel";
import { answerPasswordOffer } from "./passwordsApi";
import type { PasswordAnswer } from "./types";

type PasswordOfferBarProps = { tabId: string };

/** Asks to keep a sign-in just made in the tab. */
export function PasswordOfferBar({ tabId }: PasswordOfferBarProps) {
  const offer = usePasswordOffer(tabId);
  if (!offer) return null;

  const answer = (a: PasswordAnswer) => {
    clearPasswordOffer(tabId);
    void answerPasswordOffer(offer.id, a)
      .then(() => {
        if (a === "save") toast.success(offer.update ? "Password updated" : "Password saved");
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : "Couldn't save the password"));
  };

  return (
    <div className="flex h-9 shrink-0 items-center gap-2 border-t border-border/40 px-3 text-[12px]">
      <KeyRound className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        {offerQuestion(offer.origin, offer.update)}
        {offer.username ? <span className="text-muted-foreground"> {offer.username}</span> : null}
      </span>
      <Button size="sm" className="h-6 px-2.5 text-[11.5px]" onClick={() => answer("save")}>
        {offer.update ? "Update" : "Save"}
      </Button>
      {offer.update ? null : (
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-[11.5px] text-muted-foreground"
          onClick={() => answer("never")}
        >
          Never
        </Button>
      )}
      <Button
        size="icon"
        variant="ghost"
        className="size-6"
        aria-label="Not now"
        onClick={() => answer("dismiss")}
      >
        <X className="size-3.5" />
      </Button>
    </div>
  );
}
