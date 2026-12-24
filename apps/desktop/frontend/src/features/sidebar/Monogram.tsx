/** Two letters on a tinted tile, for an agent with no mark of its own. */
export function Monogram({ text, color }: { text: string; color: string }) {
  return (
    <>
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="5"
        fill={color}
        fillOpacity="0.16"
        stroke={color}
        strokeOpacity="0.45"
        strokeWidth="1.25"
      />
      <text
        x="12"
        y="15.3"
        textAnchor="middle"
        fill={color}
        fontSize="9.2"
        fontWeight="700"
        fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
      >
        {text}
      </text>
    </>
  );
}
