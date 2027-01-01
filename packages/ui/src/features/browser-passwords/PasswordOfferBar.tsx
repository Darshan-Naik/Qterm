import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageAskBar } from "@/features/browser/PageAskBar";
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
    <PageAskBar
      icon={KeyRound}
      question={
        <>
          {offerQuestion(offer.origin, offer.update)}
          {offer.username ? <span className="text-muted-foreground"> {offer.username}</span> : null}
        </>
      }
    >
      <Button size="sm" variant="ghost" onClick={() => answer("dismiss")}>
        Not now
      </Button>
      {offer.update ? null : (
        <Button size="sm" variant="ghost" onClick={() => answer("never")}>
          Never for this site
        </Button>
      )}
      <Button size="sm" onClick={() => answer("save")}>
        {offer.update ? "Update" : "Save"}
      </Button>
    </PageAskBar>
  );
}
