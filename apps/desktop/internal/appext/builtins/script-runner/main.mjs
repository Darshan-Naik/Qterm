// Parses quiet "name | command" lines and runs them in the focused terminal.

const parseScripts = (raw) => {
  const text = typeof raw === 'string' ? raw : '';
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const split = line.indexOf('|');
      if (split < 0) return { name: line, command: line };
      return {
        name: line.slice(0, split).trim() || line.slice(split + 1).trim(),
        command: line.slice(split + 1).trim(),
      };
    })
    .filter((row) => row.command);
};

export default async function activate(qterm) {
  const list = async () => {
    const settings = await qterm.settings.all();
    return parseScripts(settings.scripts);
  };

  qterm.commands.register('open', async () => {
    await qterm.ui.setVisible({ item: 'scripts', visible: true });
    return { ok: true };
  });

  qterm.views.onRequest('list', async () => ({ scripts: await list() }));

  qterm.views.onRequest('run', async (payload) => {
    const command = String(payload?.command || '').trim();
    if (!command) throw new Error('Pick a script to run.');
    const focused = await qterm.terminals.focused();
    if (!focused?.sessionId) throw new Error('Focus a terminal first.');
    const line = command.endsWith('\n') ? command : `${command}\n`;
    await qterm.terminals.write({ sessionId: focused.sessionId, text: line });
    await qterm.ui.toast({ message: 'Ran in focused terminal' });
    await qterm.ui.closePopover({ item: 'scripts' });
    return { ok: true, sessionId: focused.sessionId };
  });
}
