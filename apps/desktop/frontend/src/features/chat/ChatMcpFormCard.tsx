import { useMemo, useState } from "react";
import { Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { asRecord } from "./toolInput";
import type { ChatApproval, ChatApprovalForm, ChatApprovalResponse } from "./types";

const FIELD_CLASS =
  "block w-full rounded-md border border-input bg-transparent px-2 py-1 text-[12px] leading-5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

// The JSON type a field asks for, from the schema the server sent with it.
function fieldTypes(input: unknown): Record<string, string> {
  const props = asRecord(asRecord(input).properties);
  return Object.fromEntries(
    Object.entries(props).map(([k, v]) => [k, String(asRecord(v).type ?? "string")])
  );
}

function typedValue(type: string | undefined, raw: string): unknown {
  if (type === "boolean") return raw === "true";
  if ((type === "number" || type === "integer") && raw.trim() !== "" && !Number.isNaN(Number(raw))) {
    return Number(raw);
  }
  return raw;
}

/** A connected tool server asking the user for something: fields to fill in, or a page to visit first. */
export function ChatMcpFormCard({
  approval,
  form,
  disabled,
  onRespond,
}: {
  approval: ChatApproval;
  form: ChatApprovalForm;
  disabled?: boolean;
  onRespond: (resp: ChatApprovalResponse) => void;
}) {
  const fields = form.fields ?? [];
  const types = useMemo(() => fieldTypes(approval.input), [approval.input]);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map((f) => [f.id, f.value ?? ""]))
  );
  const complete = fields.every((f) => !f.required || (values[f.id] ?? "").trim() !== "");
  const url = form.url && /^https?:\/\//i.test(form.url) ? form.url : "";

  const submit = () => {
    if (fields.length === 0) {
      onRespond({ decision: "allow" });
      return;
    }
    // Blank optional fields are left out rather than sent empty.
    const out: Record<string, unknown> = {};
    for (const f of fields) {
      const raw = values[f.id] ?? "";
      if (raw === "") continue;
      out[f.id] = typedValue(types[f.id], raw);
    }
    onRespond({ decision: "submit", values: out });
  };

  return (
    <div className="mb-2 flex flex-col gap-3 rounded-xl border border-primary/40 bg-card px-3.5 py-3 text-[12.5px] shadow-sm">
      <div className="flex items-start gap-2">
        <Plug className="mt-0.5 size-4 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          {approval.reason ? <p className="text-[11px] text-muted-foreground">{approval.reason}</p> : null}
          <p className="whitespace-pre-wrap break-words font-medium text-foreground">
            {approval.title || approval.toolName || "A tool server needs input"}
          </p>
        </div>
      </div>
      {url ? (
        <button
          type="button"
          onClick={() => BrowserOpenURL(url)}
          className="self-start break-all text-left text-primary underline-offset-2 hover:underline"
        >
          {url}
        </button>
      ) : null}
      {fields.map((f) => (
        <label key={f.id} className="flex flex-col gap-1">
          <span>
            {f.label || f.id}
            {f.required ? <span className="text-muted-foreground"> (required)</span> : null}
          </span>
          {f.options?.length ? (
            <select
              value={values[f.id] ?? ""}
              disabled={disabled}
              onChange={(e) => setValues((cur) => ({ ...cur, [f.id]: e.target.value }))}
              className={FIELD_CLASS}
            >
              <option value="">Choose…</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          ) : (
            <input
              type={types[f.id] === "number" || types[f.id] === "integer" ? "number" : "text"}
              value={values[f.id] ?? ""}
              disabled={disabled}
              onChange={(e) => setValues((cur) => ({ ...cur, [f.id]: e.target.value }))}
              className={FIELD_CLASS}
            />
          )}
        </label>
      ))}
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-[11.5px]"
          disabled={disabled}
          onClick={() => onRespond({ decision: "deny" })}
        >
          Decline
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-7 px-3 text-[11.5px]"
          disabled={disabled || !complete}
          onClick={submit}
        >
          {fields.length > 0 ? "Submit" : "Done"}
        </Button>
      </div>
    </div>
  );
}
