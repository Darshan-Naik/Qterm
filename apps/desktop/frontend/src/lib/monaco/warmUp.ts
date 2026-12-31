import type { WarmUpPiece } from "@/app/warmUpSchedule";
import { monaco, syncMonacoTheme } from "./setup";
import { warmTextMate } from "./textmate";

/**
 * An editor nobody sees, made off-screen and dropped, in pieces, so the first
 * real file opens without paying for TextMate or Monaco's first layout.
 */
export function editorWarmUp(): { pieces: WarmUpPiece[]; dispose: () => void } {
  let editor: monaco.editor.IStandaloneCodeEditor | null = null;
  let model: monaco.editor.ITextModel | null = null;
  let host: HTMLDivElement | null = null;
  const dispose = () => {
    editor?.dispose();
    editor = null;
    model?.dispose();
    model = null;
    host?.remove();
    host = null;
  };
  return {
    pieces: [
      async () => {
        if (monaco.editor.getModels().length > 0) return;
        await warmTextMate();
      },
      () => {
        // A real file has already opened and paid for it.
        if (monaco.editor.getModels().length > 0) return;
        host = document.createElement("div");
        host.setAttribute("aria-hidden", "true");
        host.inert = true;
        host.style.cssText =
          "position:fixed;left:-99999px;top:0;width:800px;height:600px;overflow:hidden;pointer-events:none;";
        document.body.appendChild(host);
        model = monaco.editor.createModel("const ready = true;\n", "typescript");
        editor = monaco.editor.create(host, {
          model,
          theme: syncMonacoTheme(),
          automaticLayout: false,
          minimap: { enabled: false },
        });
        editor.layout({ width: 800, height: 600 });
      },
      dispose,
    ],
    dispose,
  };
}
