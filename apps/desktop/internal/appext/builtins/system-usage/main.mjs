const bytes = (n) => {
  const gb = n / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(gb >= 10 ? 0 : 1)} GB` : `${Math.round(n / 1024 ** 2)} MB`;
};

const percent = (value) => (value > 0 && value < 0.5 ? '<1%' : `${Math.round(value)}%`);

const toneOf = (usage) => {
  const memory = (usage.memoryUsedBytes / usage.memoryTotalBytes) * 100;
  const level = (value) => (value >= 90 ? 'error' : value >= 75 ? 'warning' : undefined);
  const memoryTone =
    usage.memoryPressure === null || usage.memoryPressure === undefined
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
      // Keep the last reading on the bar.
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

  qterm.events.on('window.visibility', ({ visible }) => (visible ? start() : stop()));
  qterm.events.on('settings.changed', (settings) => {
    readInterval(settings);
    if (!timer) return;
    stop();
    start();
  });
  start();
}
