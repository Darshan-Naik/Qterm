import { useState } from "react";
import { pickQuestion } from "./newChatMemory";
import { useFirstName } from "./useFirstName";

/** "Hi Ada." with a short question underneath, picked each time the tab opens. */
export function NewChatGreeting() {
  const name = useFirstName();
  const [question] = useState(pickQuestion);
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <h1 className="text-[22px] font-medium tracking-tight text-foreground">
        {name ? `Hi ${name}.` : "Hi there."}
      </h1>
      <p className="text-[15px] text-muted-foreground">{question}</p>
    </div>
  );
}
