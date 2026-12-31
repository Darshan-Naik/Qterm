import { Puzzle } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/icon-button";
import { errorText } from "./address";
import { openBrowserExtensionPage, useBrowserExtensions } from "./browserExtrasApi";

type ExtensionButtonsProps = {
  /** One was pressed: the menu they are in can go. */
  onUsed: () => void;
  /** One with no page of its own to open. */
  onManage: () => void;
};

/** A button for each extension that runs, for its popup or its options. */
export function ExtensionButtons({ onUsed, onManage }: ExtensionButtonsProps) {
  const running = useBrowserExtensions().filter((e) => e.enabled && e.loaded);
  if (running.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1 px-1.5 pb-1">
      {running.map((ext) => {
        const page = ext.popupUrl ? "popup" : ext.optionsUrl ? "options" : null;
        return (
          <IconButton
            key={ext.key}
            size="md"
            label={ext.name}
            onClick={() => {
              onUsed();
              if (!page) return onManage();
              void openBrowserExtensionPage(ext.key, page).catch((e) =>
                toast.error(errorText(e, `Couldn't open ${ext.name}`))
              );
            }}
          >
            {ext.icon ? <img src={ext.icon} alt="" className="size-4 rounded-sm object-contain" /> : <Puzzle />}
          </IconButton>
        );
      })}
    </div>
  );
}
