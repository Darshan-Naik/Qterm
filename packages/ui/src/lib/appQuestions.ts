import { askAboutUnsaved } from "@/lib/askUnsaved";
import { confirm, type ConfirmOptions } from "@/lib/confirm";
import type { UnsavedFile } from "@/lib/unsavedFiles";
import { AnswerAppQuestion, AppQuestionSeen, AppQuestionsReady } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

/** app_question.go's AppQuestion. */
type AppQuestion = Omit<ConfirmOptions, "onRemember"> & { id: string; unsaved?: UnsavedFile[] };

/**
 * What the app itself has to ask (quitting while agents work or text is
 * unsaved, a link that starts a session, an extension to install), asked with the window's own dialog.
 */
export function followAppQuestions(): () => void {
  const off = EventsOn("app:question", (question: AppQuestion) => {
    void AppQuestionSeen(question.id);
    if (question.unsaved?.length) {
      void askAboutUnsaved(question.unsaved).then((unsaved) =>
        AnswerAppQuestion(question.id, { ok: unsaved !== "cancel", unsaved })
      );
      return;
    }
    let remember = false;
    void confirm({ ...question, onRemember: () => (remember = true) }).then((ok) =>
      AnswerAppQuestion(question.id, { ok, remember })
    );
  });
  void AppQuestionsReady().catch(() => undefined);
  return () => off?.();
}
