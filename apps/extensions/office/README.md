# The Office

Everyone at work for you, in one room. Sessions are little people in a hoodie of
their project's colour, and bots are small robots. Open it from the title bar, or
with **Open the Office** in the command palette (⇧⌘P).

| They are | When |
| --- | --- |
| Typing at a desk | Working. Glasses for searching, shades for a command, headphones for another tool |
| Waving on the mat at the front | They need you |
| Cheering beside their desk | Done, until you have read it |
| Asleep on a sofa or at their desk | Nothing to do |

Click someone to open their session. Click a count in the corner to go to each of
them in turn, or a project's rug to go to that project.

| To | Do |
| --- | --- |
| Turn and tilt | Drag, or the arrow keys |
| Move along | Two-finger scroll, or Shift and drag |
| Zoom | Pinch, or `+` and `-` |
| See it all again | Double-click the floor, or `0` |
| Look from above | `T` |
| Hide the sidebars | `F` |

The windows, the clock and the sun keep the real time: shadows cross the floor as
the day goes, and the lamps come on in the evening. Up to 90 people fit; the rest are
counted as at home.

It reads your projects, sessions and bots, and nothing they say.

## Working on it

`node dev/serve.mjs` shows it with made-up sessions. The address takes `?hour=20.5`,
`&fireworks=1`, `&theme=light` and `&big=10,15,40` (bots, projects, sessions).

| File in `views/` | What |
| --- | --- |
| `main.js` | What is going on, who goes where, the pointer and the loop |
| `room.js` | The room, laid out for its projects, and the way across it |
| `people.js` | People and robots, and how they move |
| `materials.js` | Wood, wool, denim, hair: every surface, drawn in code |
| `outdoors.js`, `sky.js` | What is around it and behind the windows, by the hour |
| `view.js`, `finish.js` | The camera; contact shadows and tone |

`vendor/three.js` is the part of [three.js](https://threejs.org) r188 (MIT) named in
`dev/vendor-entry.js`, bundled as one ES module. Bundle that file again to change it.
