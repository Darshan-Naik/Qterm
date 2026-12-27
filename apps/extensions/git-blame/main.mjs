// Who last changed the line the cursor is on, written after it:
// "Asha, 3 months ago · fix the retry loop". Hovering it shows the whole
// commit and the pull request it came in with.
//
// Blame is read once per file version and kept; commits once per hash. A
// pull request is looked up only once the cursor rests on a line, since
// GitHub's search is slow and rate limited.

const MAX_FILES = 40;
const MAX_COMMITS = 400;
const PR_LOOKUP_DELAY_MS = 600;

const blames = new Map(); // `${projectId}\0${path}` -> { version, promise }
const commits = new Map(); // `${projectId}\0${hash}` -> promise of commit info
const prs = new Map(); // `${projectId}\0${hash}` -> pull request or null, once known
let prTimer = null;

let enabled = true;
let showPullRequests = true;

const UNITS = [
  [365 * 24 * 3600_000, 'year'],
  [30 * 24 * 3600_000, 'month'],
  [7 * 24 * 3600_000, 'week'],
  [24 * 3600_000, 'day'],
  [3600_000, 'hour'],
  [60_000, 'minute'],
];

const ago = (ts) => {
  const diff = Date.now() - ts;
  for (const [size, name] of UNITS) {
    const count = Math.floor(diff / size);
    if (count >= 1) return `${count} ${name}${count === 1 ? '' : 's'} ago`;
  }
  return 'just now';
};

const when = (ts) =>
  new Date(ts).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });

// Commit messages and names are text, not markdown.
const md = (text) =>
  String(text)
    .replace(/[\\`*_{}[\]()#+\-.!|<>~]/g, '\\$&')
    .replace(/\n/g, '  \n');

const remember = (map, key, value, max = MAX_COMMITS) => {
  map.delete(key);
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value);
  return value;
};

export default async function activate(qterm) {
  const apply = (settings) => {
    enabled = settings.enabled !== false;
    showPullRequests = settings.pullRequests !== false;
  };
  apply(await qterm.settings.all());
  qterm.events.on('settings.changed', (settings) => {
    apply(settings);
    void qterm.editor.refresh();
  });

  qterm.commands.register('toggle', async () => {
    const next = !enabled;
    enabled = next;
    await qterm.settings.set({ key: 'enabled', value: next });
    return next ? 'Line blame on' : 'Line blame off';
  });

  const blameOf = (projectId, path, version) => {
    const key = `${projectId}\0${path}`;
    const held = blames.get(key);
    if (held && held.version === version) return held.promise;
    const promise = qterm.git.blame({ projectId, path }).catch(() => null);
    remember(blames, key, { version, promise }, MAX_FILES);
    return promise;
  };

  const commitOf = (projectId, hash) => {
    const key = `${projectId}\0${hash}`;
    return (
      commits.get(key) ??
      remember(commits, key, qterm.git.commit({ projectId, hash }).catch(() => null))
    );
  };

  // Once the cursor has rested on this commit's line, find its pull request
  // and have the note asked again so the hover shows it.
  const lookUpPullRequest = (projectId, hash) => {
    clearTimeout(prTimer);
    prTimer = setTimeout(async () => {
      const key = `${projectId}\0${hash}`;
      if (prs.has(key)) return;
      const pr = await qterm.pullRequests.forCommit({ projectId, hash }).catch(() => null);
      remember(prs, key, pr);
      if (pr) void qterm.editor.refresh();
    }, PR_LOOKUP_DELAY_MS);
  };

  const hoverFor = async (projectId, commit) => {
    const info = await commitOf(projectId, commit.hash);
    const short = commit.hash.slice(0, 7);
    const lines = [
      `**${md(info?.author ?? commit.author)}**${info?.email ? ` ${md(`<${info.email}>`)}` : ''}, ` +
        `${ago(commit.ts)} (${when(commit.ts)})`,
      '',
      `**${md(info?.subject ?? commit.summary)}**`,
    ];
    if (info?.body) lines.push('', md(info.body));
    lines.push('', '---', '');
    const links = [info?.url ? `[\`${short}\`](${info.url})` : `\`${short}\``];
    if (showPullRequests) {
      const key = `${projectId}\0${commit.hash}`;
      if (prs.has(key)) {
        const pr = prs.get(key);
        if (pr) links.push(`[#${pr.number}](${pr.url}) ${md(pr.title)} · ${pr.state}`);
      } else {
        lookUpPullRequest(projectId, commit.hash);
      }
    }
    lines.push(links.join(' · '));
    return lines.join('\n');
  };

  qterm.editor.provideLineNote(async ({ projectId, path, line, version }) => {
    if (!enabled) return null;
    const blame = await blameOf(projectId, path, version);
    if (!blame) return null;
    const hash = blame.lines[line - 1];
    if (hash === undefined) return null;
    if (!hash) return { text: 'Not committed yet' };
    const commit = blame.commits[hash];
    if (!commit) return null;
    return {
      text: `${commit.author}, ${ago(commit.ts)} · ${commit.summary}`,
      hover: await hoverFor(projectId, commit),
    };
  });
}

export function deactivate() {
  clearTimeout(prTimer);
}
