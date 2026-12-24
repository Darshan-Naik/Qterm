import { ExtensionIcon } from "./ExtensionIcon";
import { hasLabel, TONE_COLOR, type ExtensionBarEntry } from "./barItems";

/** What a bar item shows: its icon, the extension's text or coloured counts, and a badge. */
export function ExtensionBarItemFace({ entry }: { entry: ExtensionBarEntry }) {
  const { item, extension, runtime } = entry;
  const labelled = hasLabel(runtime);
  return (
    <>
      {/* A labelled item may go without an icon: its text is the face. */}
      {labelled && !item.icon ? null : (
        <ExtensionIcon
          extensionId={extension.id}
          icon={item.icon}
          className={labelled ? "size-3" : "size-4"}
        />
      )}
      {runtime?.label ? <span className="max-w-[10rem] truncate">{runtime.label}</span> : null}
      {runtime?.segments?.map((segment, index) => (
        <span
          key={index}
          className="flex items-center gap-1"
          style={segment.tone ? { color: TONE_COLOR[segment.tone] } : undefined}
        >
          <span aria-hidden className="size-1.5 rounded-full bg-current" />
          {segment.text}
        </span>
      ))}
      {runtime?.badge ? (
        <span className="pointer-events-none absolute -right-0.5 -top-0.5 min-w-3.5 rounded-full bg-primary px-1 text-center text-[9px] font-semibold leading-[14px] text-primary-foreground">
          {runtime.badge}
        </span>
      ) : null}
    </>
  );
}
