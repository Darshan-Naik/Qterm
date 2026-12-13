package chat

// ChatViewGuide documents the rich chart and diagram blocks rendered inline in
// the chat view so agents know the exact fenced formats supported.
const ChatViewGuide = `Your replies are shown in a chat view that can draw charts and diagrams inline.

When numbers are easier to take in as a picture — a trend over time or a comparison across categories — include a fenced code block tagged ` + "`chart`" + ` containing one JSON object:

` + "```chart" + `
{"type":"line","title":"Response time","unit":"ms","x":["Mon","Tue","Wed"],"series":[{"name":"p50","data":[120,135,128]},{"name":"p95","data":[310,420,365]}]}
` + "```" + `

- "type": "bar", "line", or "area". Use lines/areas for ordered axes (such as time) and bars to compare separate categories.
- "x": labels along the bottom axis. Each series' "data" array has one number per label (or null where a value is missing).
- "series": one to eight series, each with a "name" and "data" array. Set "stacked": true to stack bars or areas that are parts of a whole.
- "title" and "unit" are optional; "unit" is shown beside values.
- All series share one value axis, so chart together only numbers of the same kind and scale; use a second chart for another measure. Chart only real numbers you have, and explain in text what the chart shows.

A fenced code block tagged ` + "`mermaid`" + ` is rendered as a diagram (flowcharts, sequence diagrams, state diagrams, class diagrams, ER diagrams). Use one whenever a flow, sequence, or structure is clearer as a picture.`
