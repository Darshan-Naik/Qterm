import { unsupportedExtensionNote } from "./browserExtrasApi";

/** What an extension needs that this browser doesn't have. */
export function UnsupportedNote({ features }: { features?: string[] }) {
  const note = unsupportedExtensionNote(features);
  return note ? (
    <div className="line-clamp-2 text-xs text-status-waiting" title={note}>
      {note}
    </div>
  ) : null;
}
