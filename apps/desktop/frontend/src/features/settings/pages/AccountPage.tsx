import { useCallback, useEffect, useRef, useState } from "react";
import { Call } from "@wailsio/runtime";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  ChooseAccountPhoto,
  GetAccountProfile,
  RemoveAccountPhoto,
  SetAccountName,
} from "../../../../wailsjs/go/main/App";
import { PageTitle } from "../ui/PageTitle";

type Profile = {
  id?: string;
  name: string;
  color: string;
  photo?: string;
  createdAt?: number;
};

const NAME_MAX = 40;
const EDIT_BTN =
  "flex items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters: string[] = [];
  for (const w of words) {
    const ch = [...w].find((c) => /[\p{L}\p{N}]/u.test(c));
    if (ch) letters.push(ch);
    if (letters.length === 2) break;
  }
  return (letters.join("") || "?").toUpperCase();
}

export function AccountPage() {
  const [account, setAccount] = useState<Profile | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [hasMacPhoto, setHasMacPhoto] = useState(false);
  const [name, setName] = useState("");
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const refresh = useCallback(async () => {
    try {
      const next = (await GetAccountProfile()) as Profile;
      if (!next?.name) {
        setAccount(null);
        setName("");
        setEditing(true);
        return;
      }
      setAccount(next);
      if (!editingRef.current) setName(next.name);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void (async () => {
      try {
        const available = Boolean(await Call.ByName("main.App.HasMacAccountPhoto"));
        setHasMacPhoto(available);
      } catch {
        setHasMacPhoto(false);
      }
    })();
  }, [refresh]);

  const typing = loaded && (editing || !account);

  const applied = async (result: { ok: boolean; error?: string }, what: string) => {
    if (!result.ok) {
      toast.error(`Couldn't ${what}`, { description: result.error });
      return false;
    }
    await refresh();
    return true;
  };

  const saveName = async () => {
    const next = name.trim();
    if (!next) return;
    if (next !== account?.name) {
      const done = await applied(
        (await SetAccountName(next)) as { ok: boolean; error?: string },
        "save the name",
      );
      if (!done) return;
    }
    setEditing(false);
  };

  return (
    <div>
      <PageTitle>Account</PageTitle>
      <p className="mb-6 text-[13px] leading-snug text-muted-foreground">Your name and photo.</p>

      <section className="flex flex-col items-center gap-4 rounded-xl border border-border/60 bg-card/40 px-6 py-8">
        <div className="relative">
          <div
            className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full text-[28px] font-semibold text-white"
            style={{ backgroundColor: account?.color || "#6b7c93" }}
            aria-hidden
          >
            {account?.photo ? (
              <img src={account.photo} alt="" className="h-full w-full object-cover" />
            ) : (
              initials(name || account?.name || "?")
            )}
          </div>
          {account ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Edit photo"
                title="Edit photo"
                className={`${EDIT_BTN} absolute -bottom-1 -right-1 h-7 w-7 border border-border bg-popover data-[state=open]:bg-accent data-[state=open]:text-accent-foreground`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-44">
                <DropdownMenuItem
                  onClick={() => {
                    void (async () => {
                      await applied(
                        (await ChooseAccountPhoto()) as { ok: boolean; error?: string },
                        "change the photo",
                      );
                    })();
                  }}
                >
                  Choose a photo…
                </DropdownMenuItem>
                {hasMacPhoto ? (
                  <DropdownMenuItem
                    onClick={() => {
                      void (async () => {
                        try {
                          const next = (await Call.ByName("main.App.UseMacAccountPhoto")) as Profile;
                          if (next?.name) {
                            setAccount(next);
                          } else {
                            await refresh();
                          }
                        } catch (err) {
                          toast.error("Couldn't change the photo", {
                            description: err instanceof Error ? err.message : String(err),
                          });
                        }
                      })();
                    }}
                  >
                    Use Mac photo
                  </DropdownMenuItem>
                ) : null}
                {account.photo ? (
                  <DropdownMenuItem
                    onClick={() => {
                      void (async () => {
                        await applied(
                          (await RemoveAccountPhoto()) as { ok: boolean; error?: string },
                          "change the photo",
                        );
                      })();
                    }}
                  >
                    Remove photo
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>

        {!loaded ? (
          <div className="h-8 text-[13px] text-muted-foreground">Loading…</div>
        ) : typing ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void saveName();
            }}
          >
            <Input
              autoFocus
              value={name}
              maxLength={NAME_MAX}
              placeholder="Your name"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape" || !account) return;
                e.stopPropagation();
                setEditing(false);
                setName(account.name);
              }}
              className="h-8 w-56 text-center text-[13px]"
              aria-label="Name"
            />
            <Button type="submit" size="sm" className="h-8" disabled={!name.trim()}>
              Save
            </Button>
            {account ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8"
                onClick={() => {
                  setEditing(false);
                  setName(account.name);
                }}
              >
                Cancel
              </Button>
            ) : null}
          </form>
        ) : (
          <div className="flex items-center gap-1.5">
            <span aria-hidden className="w-7" />
            <span className="max-w-[320px] truncate text-[17px] font-semibold leading-8">
              {account?.name}
            </span>
            <button
              type="button"
              aria-label="Edit name"
              title="Edit name"
              onClick={() => setEditing(true)}
              className={`${EDIT_BTN} h-7 w-7`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
