import { useMemo, useState } from "react";
import { Plug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { ANSWER_GUARD_MS, ApprovalCard, useApprovalCard, useRequestAge } from "@/features/approvals";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import { asRecord } from "./toolInput";
import type { ChatApproval, ChatApprovalForm, ChatApprovalResponse } from "./types";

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

  const keys = useApprovalCard(null);
  const { ageMs } = useRequestAge(approval.id);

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
    <ApprovalCard className="gap-2.5 p-2.5" onEscape={keys?.focusBox}>
      <div className="flex items-start gap-2">
        <Plug className="mt-0.5 size-3.5 shrink-0 text-status-waiting" />
        <div className="min-w-0 flex-1">
          {approval.reason ? <p className="text-meta text-muted-foreground">{approval.reason}</p> : null}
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
        <label key={f.id} className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">
            {f.label || f.id}
            {f.required ? <span className="font-normal"> (required)</span> : null}
          </span>
          {f.options?.length ? (
            <NativeSelect
              controlSize="sm"
              value={values[f.id] ?? ""}
              disabled={disabled}
              onChange={(e) => setValues((cur) => ({ ...cur, [f.id]: e.target.value }))}
            >
              <option value="">Choose…</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </NativeSelect>
          ) : (
            <Input
              controlSize="sm"
              type={types[f.id] === "number" || types[f.id] === "integer" ? "number" : "text"}
              value={values[f.id] ?? ""}
              disabled={disabled}
              onChange={(e) => setValues((cur) => ({ ...cur, [f.id]: e.target.value }))}
            />
          )}
        </label>
      ))}
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => onRespond({ decision: "deny" })}
        >
          Decline
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={disabled || !complete}
          onClick={(e) => {
            // Not by a key held down since before it came up.
            if (e.detail > 0 || ageMs() >= ANSWER_GUARD_MS) submit();
          }}
        >
          {fields.length > 0 ? "Submit" : "Done"}
        </Button>
      </div>
    </ApprovalCard>
  );
}
