# Doodles

A doodle is a small scene for the occasion that stands on the chat box, the same
for everyone. The app reads this folder live from the repo's default branch, so
one that lands here reaches everyone within half an hour, with no app release.
Only the repo's owner can publish: every change here needs their review.

One shows at a time. It stays until its time is over, a newer one starts, or the
user picks View › Hide Doodle, which is until the next one. Show Doodle, in the same
place, brings it back.

## Adding one

1. Write `<id>.html` here (lower-case letters, digits and dashes).
2. Try it with the `doodle_preview` tool, which shows it on this Mac only. A dev
   build (`pnpm dev`) also shows whatever is in this folder, by its dates.
3. List it in `index.json`:

| | |
| --- | --- |
| `id` | the file's name, without `.html`. A new id also shows to people who hid the last one |
| `headline` | optional; said in place of the New tab's greeting. Takes the words below |
| `from`, `until` | `2026-12-25T00:00`, by each user's own clock |

Ones for later can wait in the list. Where two overlap, the one that started last
shows, so one pushed in between takes over at once if its `from` is now: everyone gets
it, those who hid the last one too. After it, the one before comes back. Taking an entry out ends it within half an hour.

## The page

One HTML file, 1 MB at most, with everything inside it: no network, web fonts or
remote images. It runs in a sandboxed frame exactly as wide as the chat box.

- **Its floor is 6px above its bottom edge.** That is the box's top edge, whose
  corners are round (16px). Stand things on it.
- **Two sizes.** 150px tall on the New tab and in an empty chat; 40px once there is
  a conversation, with its text scrolling behind, softened. It changes while open, so follow `resize`, and draw a simpler
  scene when it is 40px.
- **Leave the background empty**, and fade things out towards the top.
- **On the New tab, buttons sit over the lowest 45px at both ends** (about 260px on
  the left, 160px on the right). Keep the characters between them.
- **Write its script as `<script type="module">`**, so its names can't clash with the
  browser's own (`top`, `name` and `status` stop a plain script dead).
- `window.doodle` holds:
  - `intro`: play the opening. True once each time the app is started; otherwise
    start from how it ends up.
  - `still`: the user has motion turned down. Draw one frame and stop.
  - `dark`: the theme. Also `data-theme` on `<html>`.
  - `name`, `firstName`: empty when the app has no name for the user.
- **Words** are filled in on the user's own Mac, anywhere in the page: `{{name}}`,
  `{{firstName}}`, `{{greeting}}`, `{{time}}`, `{{date}}` and `{{day}}`. With no name
  known, the first two say "there".
- The pointer and clicks reach the page. Keys don't, and a click never takes the
  keyboard from the chat box.

## Keeping it out of the way

People work under this all day.

- The opening is 6 seconds at most. After it, only small, slow movement: a blink, a
  twinkle, a few flakes. Nothing that flashes or loops quickly.
- No sound.
- 30 frames a second is plenty once it has settled, and none once nobody has pointed at it
  for 20 seconds. Start nothing new by then, let what is moving finish, and wake on the
  pointer. Wait with a timer and then ask for one frame; asking for every frame and
  skipping most still wakes the Mac 120 times a second:

  ```js
  let woke = performance.now(), timer = 0, resting = false, last = 0;
  const tired = () => performance.now() - woke > 20_000;
  const soon = (ms) => { clearTimeout(timer); timer = setTimeout(() => requestAnimationFrame(frame), ms); };
  const wake = () => { woke = performance.now(); if (resting) { resting = false; soon(0); } };
  const frame = (now) => {
    const dt = Math.min(.05, (now - last) / 1000); last = now; draw(dt);
    resting = tired() && nothingIsMoving(); if (!resting) soon(25);
  };
  addEventListener('pointermove', wake);
  if (doodle.still) draw(0); else soon(0);
  ```
- Few colours, softer than the app's own text.
