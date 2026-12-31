/**
 * An extension's image for a state. Tinted, its shape is cut out of the colour
 * an orb would have; otherwise it is shown as it is.
 */
export function ActivityImage({ url, tint, size, label }: { url: string; tint?: boolean; size: number; label?: string }) {
  const box = { width: size, height: size };
  if (!tint) return <img src={url} alt={label ?? ""} draggable={false} style={box} />;
  return (
    <span
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
      style={{ ...box, backgroundColor: "currentColor", mask: `url("${url}") center / contain no-repeat` }}
    />
  );
}
