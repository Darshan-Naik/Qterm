import { useState } from "react";
import { useDoodle } from "@/features/doodle";
import { pickQuestion } from "./newChatMemory";
import { useFirstName } from "./useFirstName";

/**
 * "Hi Ada." with a short question underneath, picked each time the tab opens.
 * The occasion's doodle may have a greeting of its own.
 */
export function NewChatGreeting() {
  const name = useFirstName();
  const [question] = useState(pickQuestion);
  const headline = useDoodle()?.headline;
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <img
        src="/icon.svg"
        alt=""
        width={56}
        height={56}
        draggable={false}
        className="mb-1 size-14 select-none"
      />
      <h1 className="text-xl font-medium tracking-tight text-foreground">
        {headline || (name ? `Hi ${name}.` : "Hi there.")}
      </h1>
      <p className="text-base text-muted-foreground">{question}</p>
    </div>
  );
}
