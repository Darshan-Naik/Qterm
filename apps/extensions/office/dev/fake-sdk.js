(() => {
  const q = new URLSearchParams(location.search);
  // ?hour=20.5 &fireworks=1 &theme=light &n=40 &states=running,idle,done &big=10,15,40
  window.OFFICE_TEST = {};
  if (q.has('hour')) window.OFFICE_TEST.hour = Number(q.get('hour'));
  if (q.has('fireworks')) window.OFFICE_TEST.fireworks = q.get('fireworks') === '1';
  const light = q.get('theme') === 'light';
  const tokens = light
    ? {
        background: '#fbfbfc',
        foreground: '#1b1b20',
        'muted-foreground': '#6d6d78',
        border: '#dcdce2',
        popover: '#fff',
        'popover-foreground': '#1b1b20',
        ring: '#7c6cf0',
      }
    : {
        background: '#16161a',
        foreground: '#ececf1',
        'muted-foreground': '#9a9aa6',
        border: '#33333c',
        popover: '#202026',
        'popover-foreground': '#ececf1',
        ring: '#8f80ff',
      };
  for (const [k, v] of Object.entries(tokens)) document.documentElement.style.setProperty(`--${k}`, v);
  document.head.insertAdjacentHTML(
    'beforeend',
    '<style>*{box-sizing:border-box}body{margin:0;font:13px system-ui;color:var(--foreground)}button{font:inherit}</style>',
  );
  const projects = [
    { id: 'p1', name: 'storefront', color: '#6d9bf0' },
    { id: 'p2', name: 'payments-api', color: '#e5789b' },
    { id: 'p3', name: 'design-kit', color: '#5fbf8f' },
    { id: 'p4', name: 'field-notes', color: '#e3a44f' },
  ];
  const names = [
    'Fix the retry loop',
    'Checkout copy',
    'Bundle size',
    'Search page',
    'Refund flow',
    'Webhook logs',
    'Colour tokens',
    'Button states',
    'Weekly notes',
    'Release script',
  ];
  const at = ['p1', 'p1', 'p1', 'p1', 'p2', 'p2', 'p3', 'p3', 'p4', 'p1'];
  const states = (
    q.get('states') ?? 'running,running,idle,waiting,running,idle,running,idle,idle,idle'
  ).split(',');
  const many = Number(q.get('n') ?? names.length);
  const sessions = Array.from({ length: many }, (_, i) => ({
    id: `s${i}`,
    name: names[i % 10],
    projectId: at[i % 10],
    state: states[i % states.length] === 'done' ? 'idle' : states[i % states.length],
    isBot: false,
    background: false,
    createdAt: i,
  }));
  sessions.push({
    id: 'b1',
    name: 'Reviewer',
    projectId: 'home',
    state: q.get('bot') ?? 'running',
    isBot: true,
    background: false,
    createdAt: 50,
  });
  const doneIds = new Set(
    sessions.filter((s, i) => states[i % states.length] === 'done' && !s.isBot).map((s) => s.id),
  );
  // ?big=1: ten bots, fifteen projects, forty sessions.
  let bots = [{ id: 'bot1', name: 'Reviewer', face: 'cat', color: '#f0a35a', sessionId: 'b1', jobs: [] }];
  if (q.has('big')) {
    const [nb, np, ns] = (q.get('big') === '1' ? '10,15,40' : q.get('big')).split(',').map(Number);
    const words = [
      'storefront',
      'payments-api',
      'design-kit',
      'field-notes',
      'print-shop',
      'search-core',
      'logistics',
      'ads-manager',
      'mobile-shell',
      'data-pipes',
      'auth-service',
      'catalog',
      'returns-portal',
      'growth-lab',
      'infra-tools',
    ];
    const inks = [
      '#6d9bf0',
      '#e5789b',
      '#5fbf8f',
      '#e3a44f',
      '#a78bfa',
      '#4fc3d9',
      '#ef7f5a',
      '#9ccc65',
      '#f06fc0',
      '#7986cb',
      '#d4a373',
      '#4db6ac',
      '#e57373',
      '#ba9bff',
      '#90a4ae',
    ];
    projects.length = 0;
    for (let i = 0; i < np; i += 1)
      projects.push({ id: `p${i}`, name: words[i % 15], color: inks[i % 15] });
    sessions.length = 0;
    // Uneven, as it is: a few busy projects, a long tail.
    const share = (i) =>
      i % 5 === 0
        ? `p${(i / 5) % Math.min(5, np)}`
        : `p${Math.floor((((i * 7919) % 97) / 97) * (i % 3 ? np : Math.min(4, np)))}`;
    const mix = ['running', 'idle', 'running', 'idle', 'waiting', 'idle', 'running', 'idle', 'idle', 'done'];
    for (let i = 0; i < ns; i += 1)
      sessions.push({
        id: `s${i}`,
        name: `${names[i % 10]} ${i}`,
        projectId: share(i),
        // Some are in a worktree of their project.
        worktree: i % 5 === 0 ? `fix-${i / 5}` : undefined,
        state: mix[i % 10] === 'done' ? 'idle' : mix[i % 10],
        isBot: false,
        background: false,
        createdAt: i,
      });
    doneIds.clear();
    sessions.forEach((s, i) => mix[i % 10] === 'done' && doneIds.add(s.id));
    bots = Array.from({ length: nb }, (_, i) => ({
      id: `bot${i}`,
      name: `Bot ${i + 1}`,
      face: 'cat',
      color: inks[(i * 4) % 15],
      sessionId: `b${i}`,
      jobs: [],
    }));
    bots.forEach((b, i) =>
      sessions.push({
        id: `b${i}`,
        name: b.name,
        projectId: 'home',
        state: i % 3 ? 'idle' : 'running',
        isBot: true,
        background: false,
        createdAt: 100 + i,
      }),
    );
  }
  const handlers = {};
  const fire = (n, p) => (handlers[n] ?? []).forEach((h) => h(p));
  const pick = (f) => sessions.filter(f).map((s) => ({ sessionId: s.id }));
  window.opened = [];
  window.fake = {
    set: (id, state) => {
      sessions.find((s) => s.id === id).state = state;
      doneIds.delete(id);
      fire('session.status', {});
    },
    done: (id) => {
      sessions.find((s) => s.id === id).state = 'idle';
      doneIds.add(id);
      fire('activity.changed', {});
    },
    add: (s) => {
      sessions.push({ isBot: false, background: false, state: 'running', createdAt: Date.now(), ...s });
      fire('session.created', {});
    },
    drop: (id) => {
      sessions.splice(
        sessions.findIndex((s) => s.id === id),
        1,
      );
      fire('session.removed', {});
    },
    // thinking, searching, editing, command, tool
    doing: (sessionId, doing) => {
      sessions.find((s) => s.id === sessionId).doing = doing;
      fire('session.doing', { sessionId, doing });
    },
  };
  window.qterm = {
    ready: Promise.resolve({}),
    projects: { list: async () => projects },
    sessions: { list: async () => sessions.map((s) => ({ doing: '', ...s })) },
    bots: { list: async () => bots },
    activity: {
      get: async () => ({
        input: pick((s) => s.state === 'waiting'),
        running: pick((s) => s.state === 'running'),
        done: pick((s) => doneIds.has(s.id)),
      }),
    },
    ui: {
      revealSession: async (p) => void window.opened.push(p.sessionId),
      setSidebar: async (p) => void (window.sidebars ??= []).push(p),
    },
    storage: { get: async () => null, set: async (p) => void (window.saved = p.value) },
    events: { on: (n, h) => ((handlers[n] ??= []).push(h), () => {}) },
  };
})();
