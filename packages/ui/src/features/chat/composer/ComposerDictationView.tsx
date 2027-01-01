import { DictationView, useDictation } from "@/features/dictation";

/**
 * Isolated subscriber for live dictation transcripts so mounted non-dictating
 * composers do not re-render on speech updates.
 */
export function ComposerDictationView({ before }: { before: string }) {
  const dictation = useDictation();
  if (dictation.phase === "idle") return null;
  return (
    <DictationView
      phase={dictation.phase}
      text={dictation.text}
      before={before}
      className="-ml-1.5 -mt-1"
    />
  );
}
