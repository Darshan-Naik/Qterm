import { DownloadDialog } from "./DownloadDialog";
import { DialogActions } from "./DialogActions";
import { GatekeeperGuide } from "./GatekeeperGuide";
import { InstallCommand } from "./InstallCommand";

export function OpenAnywayDialog({ onNext }: { onNext: () => void }) {
  return (
    <DownloadDialog title="Mac is going to look suspicious" step={1} onClose={onNext} closeOnOverlay wide>
      <p className="text-[14px] leading-relaxed text-muted-foreground">
        Your download is already going. Apple will block unsigned Qterm. Follow the path: skip Move to Trash,
        then Open Anyway.
      </p>
      <GatekeeperGuide />
      <InstallCommand className="mt-4" label="Or skip all of that. Paste this in Terminal:" />
      <DialogActions>
        <button
          type="button"
          data-dialog-primary
          onClick={onNext}
          className="inline-flex h-10 items-center justify-center rounded-lg bg-foreground px-4 text-[14px] font-medium text-background transition hover:bg-white"
        >
          Got it
        </button>
      </DialogActions>
    </DownloadDialog>
  );
}
