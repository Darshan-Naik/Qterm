import { memo } from "react";

/** Questions the agent asked and what the user picked, shown as the exchange it was. */
export const ChatAnsweredQuestions = memo(function ChatAnsweredQuestions({
  answers,
}: {
  answers: Record<string, string>;
}) {
  return (
    <div className="flex flex-col gap-2">
      {Object.entries(answers).map(([question, answer]) => (
        <div key={question} className="flex flex-col gap-1.5">
          <p className="text-[12.5px] text-muted-foreground">{question}</p>
          <div className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-none border border-border/60 bg-chat-user px-4 py-2 text-[13.5px] leading-relaxed text-chat-user-foreground">
            {answer}
          </div>
        </div>
      ))}
    </div>
  );
});
