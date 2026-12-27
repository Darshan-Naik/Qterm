// Keeps the title-bar chip current: one dot and a count per kind of session
// that has something to say. The list itself is the popover's (popover.html).
//
// Nothing is polled: the app says when the lists change.

// By urgency, not recency: blocked on the user first, then finished and
// unread, then mid-turn.
const BUCKETS = [
  { key: 'input', tone: 'warning' },
  { key: 'done', tone: 'success' },
  { key: 'running', tone: 'running' },
];

export default async function activate(qterm) {
  const show = async (activity) => {
    const segments = BUCKETS.filter(({ key }) => activity[key].length > 0).map(({ key, tone }) => ({
      text: String(activity[key].length),
      tone,
    }));
    try {
      // Off the bar when there is nothing to report, so it is quiet in the
      // common case and only lights up on real signal.
      await qterm.ui.setVisible({ item: 'activity', visible: segments.length > 0 });
      await qterm.ui.setLabel({ item: 'activity', segments });
    } catch {
      // The app's window is closed; the next change draws it.
    }
  };

  qterm.events.on('activity.changed', show);
  await show(await qterm.activity.get());
}
