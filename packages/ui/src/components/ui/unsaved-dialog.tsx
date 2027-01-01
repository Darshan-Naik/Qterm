import { Button } from "./button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./dialog";

export type UnsavedAnswer = "save" | "discard" | "cancel";

/** What to do with unsaved text before it goes. */
export function UnsavedDialog({
  title,
  detail,
  onAnswer,
}: {
  title: string;
  detail: string;
  onAnswer: (answer: UnsavedAnswer) => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onAnswer("cancel")}>
      <DialogContent size="sm" showClose={false}>
        <DialogHeader className="border-b-0 pb-2 pr-5">
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription className="whitespace-pre-line break-words">{detail}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" size="sm" className="mr-auto" onClick={() => onAnswer("discard")}>
            Don't save
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onAnswer("cancel")}>
            Cancel
          </Button>
          <Button size="sm" autoFocus onClick={() => onAnswer("save")}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
