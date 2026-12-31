import { confirm, type ConfirmOptions } from "@/lib/confirm";
import { AnswerAppQuestion, AppQuestionSeen, AppQuestionsReady } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

/** app_question.go's AppQuestion. */
type AppQuestion = Omit<ConfirmOptions, "onRemember"> & { id: string };

/**
 * What the app itself has to ask (quitting while agents work, a link that starts
 * a session, an extension to install), asked with the window's own dialog.
 */
export function followAppQuestions(): () => void {
  const off = EventsOn("app:question", (question: AppQuestion) => {
    void AppQuestionSeen(question.id);
    let remember = false;
    void confirm({ ...question, onRemember: () => (remember = true) }).then((ok) =>
      AnswerAppQuestion(question.id, { ok, remember })
    );
  });
  void AppQuestionsReady().catch(() => undefined);
  return () => off?.();
}
