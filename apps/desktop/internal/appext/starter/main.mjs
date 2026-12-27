// The background script. Runs in a Node process of its own, started when the
// extension is switched on. The default export is called once with `qterm`.

const addNote = async (qterm, text) => {
  const notes = (await qterm.storage.get({ key: 'notes' })) ?? [];
  notes.push({ text, at: Date.now() });
  await qterm.storage.set({ key: 'notes', value: notes });
  // Reaches every open page of this extension as the event "notes.changed".
  qterm.views.post('notes.changed', notes);
  return notes;
};

export default async function activate(qterm) {
  qterm.log('Starter is up.');

  // Commands declared in the manifest without "open" are answered here.
  qterm.commands.register('count-sessions', async () => {
    const sessions = await qterm.sessions.list();
    const working = sessions.filter((session) => session.state === 'running').length;
    await qterm.ui.setBadge({ item: 'status', text: working ? String(working) : '' });
    // Text beside the bottom-bar item's icon.
    await qterm.ui.setLabel({ item: 'sessions', text: `${sessions.length} sessions` });
    // A string returned from a command is shown as a toast.
    return `${sessions.length} sessions, ${working} working.`;
  });

  // A bar item that opens a menu: its command asks the app to draw one by it.
  qterm.commands.register('sessions-menu', async () => {
    const picked = await qterm.ui.showMenu({
      item: 'sessions',
      items: [
        { id: 'count', label: 'Count sessions', icon: 'hash' },
        { id: 'note', label: 'New note…', icon: 'notebook-pen' },
        { separator: true },
        { id: 'clear', label: 'Clear notes', destructive: true },
      ],
    });
    if (picked === 'count') {
      const sessions = await qterm.sessions.list();
      await qterm.ui.toast({ message: `${sessions.length} sessions` });
    }
    if (picked === 'note') {
      // A dialog of the extension's own; resolves what its page closed it with.
      const result = await qterm.ui.openDialog({ dialog: 'new-note' });
      if (result?.text) await addNote(qterm, result.text);
    }
    if (picked === 'clear') {
      const sure = await qterm.ui.confirm({ title: 'Clear all notes?', destructive: true, confirmLabel: 'Clear' });
      if (sure) {
        await qterm.storage.set({ key: 'notes', value: [] });
        qterm.views.post('notes.changed', []);
      }
    }
  });

  // Composer actions run a command with { sessionId, text }.
  qterm.commands.register('count-text', ({ text }) => `${text.trim().split(/\s+/).filter(Boolean).length} words typed.`);

  // Message actions run one with { sessionId, role, itemId, text }.
  qterm.commands.register('save-note', async ({ text }) => {
    await addNote(qterm, text.slice(0, 400));
    await qterm.ui.showSidebar({ view: 'notes' });
    return 'Saved to notes.';
  });

  // A tool agents can call (declared under contributes.tools).
  qterm.tools.register('save_note', async ({ text }) => {
    const notes = await addNote(qterm, String(text));
    return { saved: true, count: notes.length };
  });

  // Pages ask the script for things with qterm.worker.request(name, payload).
  qterm.views.onRequest('notes.list', async () => (await qterm.storage.get({ key: 'notes' })) ?? []);
  qterm.views.onRequest('notes.clear', async () => {
    await qterm.storage.set({ key: 'notes', value: [] });
    qterm.views.post('notes.changed', []);
    return [];
  });

  // Events from the app (these two need "workspace:read").
  qterm.events.on('session.status', async ({ sessionId, state }) => {
    if (state !== 'waiting') return;
    const session = await qterm.sessions.get({ sessionId });
    await qterm.notifications.show({ title: 'An agent is waiting', body: session.name });
  });
  qterm.events.on('session.created', (session) => qterm.log(`New session: ${session.name}`));
}

// Optional: called before the script is stopped (reload, switch off, quit).
export function deactivate() {}
