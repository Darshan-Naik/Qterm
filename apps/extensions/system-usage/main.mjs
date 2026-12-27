// Keeps the title-bar chip current: the whole machine's CPU and memory, the
// question being "is this Mac struggling". The breakdown by session is the
// popover's (popover.html), asked for only while it is open.

const bytes = (n) => {
  const gb = n / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(gb >= 10 ? 0 : 1)} GB` : `${Math.round(n / 1024 ** 2)} MB`;
};

// A machine that is working but under half a percent shouldn't read as idle.
const percent = (value) => (value > 0 && value < 0.5 ? '<1%' : `${Math.round(value)}%`);

// One colour for the chip. Memory running short outranks a busy CPU, since
// that is what makes everything else slow; and memory is judged by pressure
// where the OS reports it — a Mac at 90% used is usually just caching.
const toneOf = (usage) => {
  const memory = (usage.memoryUsedBytes / usage.memoryTotalBytes) * 100;
  const level = (value) => (value >= 90 ? 'error' : value >= 75 ? 'warning' : undefined);
  const memoryTone =
    usage.memoryPressure === null
      ? level(memory)
      : usage.memoryPressure === 'critical'
        ? 'error'
        : usage.memoryPressure === 'warning'
          ? 'warning'
          : undefined;
  return memoryTone ?? level(usage.cpuPercent);
};

export default async function activate(qterm) {
  let timer = null;
  // How often, as the user has it in Settings → Extensions.
  let intervalMs = 5_000;
  const readInterval = (settings) => {
    intervalMs = (Number(settings.interval) || 5) * 1000;
  };
  readInterval(await qterm.settings.all());

  const sample = async () => {
    try {
      const usage = await qterm.system.usage({ breakdown: false });
      await qterm.ui.setLabel({
        item: 'usage',
        text: `${percent(usage.cpuPercent)} · ${bytes(usage.memoryUsedBytes)}`,
        tone: toneOf(usage),
      });
    } catch {
      // A failed reading keeps the last one on the bar.
    }
  };

  const start = () => {
    if (timer) return;
    void sample();
    timer = setInterval(sample, intervalMs);
  };
  const stop = () => {
    clearInterval(timer);
    timer = null;
  };

  // Nothing samples while the window is hidden; it picks up with a fresh
  // reading the moment it is shown again.
  qterm.events.on('window.visibility', ({ visible }) => (visible ? start() : stop()));
  qterm.events.on('settings.changed', (settings) => {
    readInterval(settings);
    if (!timer) return;
    stop();
    start();
  });
  start();
}
