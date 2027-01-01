import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { closeAbout, useUI } from "@/store/ui";
import { AboutInfo } from "../../../wailsjs/go/main/App";
import { checkForUpdates } from "@/features/updates";
import { VersionButton } from "./VersionButton";

type AboutData = Awaited<ReturnType<typeof AboutInfo>>;

const aboutFallback: AboutData = {
  title: "Qterm",
  description: "One calm workspace for every coding agent, on all your machines.",
  version: "",
  author: "",
};

export function AboutDialog() {
  const open = useUI((s) => s.aboutOpen);
  const [info, setInfo] = useState<AboutData>(aboutFallback);

  useEffect(() => {
    let cancelled = false;
    void AboutInfo().then((data) => {
      if (!cancelled) setInfo(data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) closeAbout();
      }}
    >
      <DialogContent
        size="xs"
        showClose={false}
        className="text-center"
        aria-describedby={undefined}
      >
        <div className="flex flex-col items-center gap-4 px-6 pb-6 pt-8">
          <img
            src="/icon.svg"
            alt=""
            width={72}
            height={72}
            className="h-[72px] w-[72px] rounded-[18px] shadow-lg ring-1 ring-border/50"
            draggable={false}
          />

          <div className="space-y-2">
            <DialogTitle className="text-lg font-semibold tracking-tight">{info.title}</DialogTitle>
            <p className="min-h-[2.75rem] text-sm leading-relaxed text-muted-foreground">
              {info.description}
            </p>
          </div>

          <div className="min-h-[2.5rem] space-y-0.5 text-xs text-muted-foreground/90">
            {info.version ? <VersionButton version={info.version} /> : <p>{"\u00A0"}</p>}
            <p>{info.author ? `Designed by ${info.author}` : "\u00A0"}</p>
          </div>

          <div className="flex w-full flex-col items-center gap-2">
            <Button
              variant="ghost"
              className="min-w-[88px] text-muted-foreground"
              onClick={() => {
                // Its answer is a toast, which this would stand over.
                closeAbout();
                void checkForUpdates();
              }}
            >
              Check for updates
            </Button>
            <DialogClose asChild>
              <Button className="min-w-[88px]">
                Close
              </Button>
            </DialogClose>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
