/** Beside a branch that another checkout is on: which kind. */
export function CheckoutTag({ place }: { place: string | null }) {
  return place ? (
    <span className="shrink-0 rounded bg-muted px-1.5 py-px text-micro text-muted-foreground">{place}</span>
  ) : null;
}
