// Keeps the title-bar chip current for sessions that need attention.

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
      await qterm.ui.setVisible({ item: 'activity', visible: segments.length > 0 });
      await qterm.ui.setLabel({ item: 'activity', segments });
    } catch {
      // Window closed; next change redraws.
    }
  };

  qterm.events.on('activity.changed', show);
  await show(await qterm.activity.get());
}
