// Title-bar chip that mirrors keep-awake state.

async function paint(qterm, active) {
  try {
    await qterm.ui.setLabel({
      item: 'caffeine',
      text: active ? 'Awake' : 'Sleep ok',
      tone: active ? 'warning' : undefined,
    });
  } catch {
    // Window closed; next toggle redraws.
  }
}

export default async function activate(qterm) {
  const refresh = async () => {
    const status = await qterm.system.keepAwake();
    await paint(qterm, !!status?.active);
    return !!status?.active;
  };

  qterm.commands.register('toggle', async () => {
    const active = await refresh();
    const next = await qterm.system.keepAwake({ active: !active });
    await paint(qterm, !!next?.active);
    await qterm.ui.toast({
      message: next?.active ? 'Keeping this machine awake' : 'Sleep allowed again',
      tone: next?.active ? 'warning' : undefined,
    });
    return next;
  });

  qterm.views.onRequest('status', async () => ({ active: await refresh() }));
  qterm.views.onRequest('set', async (payload) => {
    const next = await qterm.system.keepAwake({ active: !!payload?.active });
    await paint(qterm, !!next?.active);
    return next;
  });

  await refresh();
}
