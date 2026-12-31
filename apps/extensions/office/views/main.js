import * as THREE from '../vendor/three.js';
import { LOOKS, Person, SIZE, TALL, hashOf, toHex } from './people.js';
import { buildRoom, planRoom } from './room.js';
import { Sky, occasion, sunAt } from './sky.js';
import { Outdoors } from './outdoors.js';
import { HOME, View } from './view.js';
import { Finish } from './finish.js';
import { RoomEnvironment } from '../vendor/three.js';

const { qterm } = window;
// Only the page in dev/ sets this: an hour, or fireworks, to look at.
const TEST = window.OFFICE_TEST ?? {};
const stage = document.getElementById('stage');
const tags = document.getElementById('tags');
const summary = document.getElementById('summary');
const empty = document.getElementById('empty');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const MOST = 90;
const DESKS = 12; // to a project
const BOTS = '__bots';

// ── What is going on ────────────────────────────────────────────────────────
const world = {
  projects: [],
  sessions: [],
  bots: [],
  activity: { input: [], done: [], running: [] },
  doing: new Map(),
  // Whether the app says what a session is doing, or it has to be read off its tools.
  told: false,
};

// The app's word for it, as what is worn and said for it here.
const DOING = { command: 'command', editing: 'write', searching: 'search', tool: 'tool' };

const kindOf = (tool) => {
  if (!tool) return null;
  if (/bash|shell|exec|command|terminal/i.test(tool)) return 'command';
  if (/edit|write|patch|create|replace/i.test(tool)) return 'write';
  if (/read|grep|glob|search|find|fetch|list|view/i.test(tool)) return 'search';
  return 'tool';
};
const WORDS = {
  command: 'Running a command',
  write: 'Writing',
  search: 'Looking around',
  tool: 'Using a tool',
};

const refresh = async () => {
  const [projects, sessions, bots, activity] = await Promise.all([
    qterm.projects.list(),
    qterm.sessions.list(),
    qterm.bots.list().catch(() => []),
    qterm.activity.get(),
  ]);
  Object.assign(world, { projects, sessions, bots, activity });
  world.told = sessions.some((s) => 'doing' in s);
  if (world.told) for (const s of sessions) world.doing.set(s.id, DOING[s.doing] ?? null);
  arrange();
};
let queued = 0;
const refreshSoon = () => {
  clearTimeout(queued);
  queued = setTimeout(() => refresh().catch(console.error), 150);
};

// ── The scene ───────────────────────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
stage.append(renderer.domElement);

const finish = new Finish(renderer);
const scene = new THREE.Scene();
// Something for smooth things to reflect.
{
  const maker = new THREE.PMREMGenerator(renderer);
  scene.environment = maker.fromScene(new RoomEnvironment(), 0.04).texture;
  maker.dispose();
}
const view = new View();
const { camera } = view;

const fill = new THREE.HemisphereLight('#ffffff', '#c9a98a', 1.5);
const front = new THREE.DirectionalLight('#ffffff', 0.7);
front.position.set(6, 9, 12);
const sun = new THREE.DirectionalLight('#fff1dc', 2.8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 5;
front.target.position.set(8, 0, 6);
scene.add(fill, front, front.target, sun, sun.target);

const sky = new Sky();
const outdoors = new Outdoors(scene);
let room = null;
let shape = '';
let lamps = 0;
const people = new Map();

const hourNow = () => {
  const d = new Date();
  return TEST.hour ?? d.getHours() + d.getMinutes() / 60;
};

const light = (dt = 0) => {
  const day = occasion(new Date());
  const l = sky.draw(hourNow(), dt, TEST.fireworks ?? day.fireworks);
  sun.color.copy(l.sun);
  sun.intensity = l.sunPower;
  if (room) {
    const far = Math.hypot(room.W, room.D) * 0.75;
    sun.position.copy(sun.target.position).addScaledVector(sunAt(hourNow()), far);
    renderer.shadowMap.needsUpdate = true;
  }
  fill.intensity = l.fill * 0.42;
  scene.environmentIntensity = 0.3 - l.lamps * 0.14;
  fill.color.copy(new THREE.Color('#ffffff').lerp(l.sun, l.lamps * 0.45));
  front.intensity = 0.55 * (1 - l.lamps * 0.75);
  lamps = l.lamps;
  outdoors.light(l);
  room?.setLamps(l.lamps);
};

const aspectOf = () =>
  Math.round(Math.min(3, Math.max(0.6, stage.clientWidth / Math.max(1, stage.clientHeight))) * 5) / 5;

const frame = () => {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  inView = w > 0 && h > 0;
  if (!inView || !room) return;
  renderer.setSize(w, h);
  finish.setSize();
  view.fit(room, w, h);
  dirty = true;
  // Another shape of window, another way to lay the room out.
  clearTimeout(reshaping);
  if (aspectOf() !== aspect) reshaping = setTimeout(arrange, 250);
};
let reshaping = 0;
let aspect = 0;
// Behind another tab it has no size, and nothing is drawn.
let inView = true;

const build = (plan) => {
  room?.dispose();
  room = buildRoom(plan, sky, occasion(new Date()));
  scene.add(room.group);
  room.setClock(new Date());
  const { W, D } = room;
  outdoors.around(W, D, room.door.z);
  room.showWalls(Math.sin(view.now.azimuth), Math.cos(view.now.azimuth));
  sun.target.position.set(W * 0.5, 0, D * 0.45);
  const reach = Math.hypot(W, D) / 2 + 2;
  Object.assign(sun.shadow.camera, {
    left: -reach,
    right: reach,
    top: reach,
    bottom: -reach,
    near: 0.5,
    far: reach * 3,
  });
  sun.shadow.camera.updateProjectionMatrix();
  light();
  renderer.shadowMap.needsUpdate = true;
  frame();
};

// Desks are added in pairs and kept while the project is here: the room is not
// laid out again each time a session comes or goes.
const spare = new Map();
const desksFor = (id, people, pods) => {
  const least = pods > 7 ? 1 : 2;
  const need = Math.min(DESKS, people <= 1 ? least : people + (people % 2));
  const desks = Math.max(need, spare.get(id) ?? 0);
  spare.set(id, desks);
  return desks;
};

// ── Who goes where ──────────────────────────────────────────────────────────
const arrange = () => {
  const projects = new Map(world.projects.map((p) => [p.id, p]));
  const waiting = new Set(world.activity.input.map((s) => s.sessionId));
  const done = new Set(world.activity.done.map((s) => s.sessionId));
  const running = new Set(world.activity.running.map((s) => s.sessionId));
  const botOf = new Map(world.bots.map((b) => [b.sessionId, b]));
  const modeOf = (s) =>
    waiting.has(s.id) || s.state === 'waiting'
      ? 'waiting'
      : running.has(s.id) || s.state === 'running'
        ? 'working'
        : done.has(s.id) || s.state === 'done'
          ? 'done'
          : 'idle';
  const weight = { waiting: 0, working: 1, done: 2, idle: 3 };

  const crowd = world.sessions
    .filter((s) => !s.background)
    .map((s) => {
      const bot = botOf.get(s.id);
      const project = projects.get(s.projectId);
      const isBot = Boolean(bot || s.isBot);
      return {
        id: s.id,
        name: bot?.name ?? s.name,
        isBot,
        face: bot?.face,
        pod: isBot ? BOTS : (project?.id ?? s.projectId),
        // Outside any project, it is in the user's home folder.
        place: isBot ? 'Bot' : (project?.name ?? 'Home'),
        // One in a worktree sits with its project, and says which it is.
        tree: isBot ? '' : (s.worktree ?? ''),
        color: isBot ? (bot?.color ?? '#a78bfa') : (project?.color ?? '#8b8b99'),
        mode: modeOf(s),
        doing: world.doing.get(s.id),
        at: s.createdAt,
      };
    })
    .sort((a, b) => weight[a.mode] - weight[b.mode] || Number(b.isBot) - Number(a.isBot) || b.at - a.at);
  const here = crowd.slice(0, MOST);

  // No two in a corner alike, for as long as there are enough looks.
  const taken = new Map();
  for (const p of [...here].sort((a, b) => a.at - b.at)) {
    const used = taken.get(p.pod) ?? new Set();
    taken.set(p.pod, used);
    let look = hashOf(p.id) % LOOKS;
    // By the hair first: it is what tells them apart from afar.
    for (let i = 0; i < 10 && used.has(look % 10); i += 1) look = (look + 1) % LOOKS;
    used.add(look % 10);
    p.look = people.get(p.id)?.info.look ?? look;
  }

  const byPod = new Map();
  for (const p of here) byPod.set(p.pod, [...(byPod.get(p.pod) ?? []), p]);
  const order = [BOTS, ...world.projects.map((p) => p.id)];
  const pods = [...byPod]
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([id, list]) => ({
      id,
      name: id === BOTS ? 'Bots' : list[0].place,
      color: toHex(id === BOTS ? '#a78bfa' : list[0].color),
      desks: desksFor(id, list.length, byPod.size),
    }));
  for (const id of spare.keys()) if (!byPod.has(id)) spare.delete(id);
  if (!pods.length) pods.push({ id: '__none', name: '', color: '#a9b4c2', desks: 2 });
  aspect = aspectOf();
  const plan = planRoom(pods, aspect);
  const next = JSON.stringify([plan, occasion(new Date()).lights]);
  const rebuilt = next !== shape;
  if (rebuilt) {
    shape = next;
    build(plan);
  }

  for (const [id, person] of people)
    if (!here.some((p) => p.id === id)) {
      person.tag.remove();
      person.dispose();
      people.delete(id);
    }

  // Desks belong to people: the same one each time, while the room stands.
  const deskOf = new Map();
  for (const [pod, list] of byPod) {
    const seats = room.seats.get(pod);
    [...list].sort((a, b) => a.at - b.at).forEach((p, i) => deskOf.set(p.id, seats[i] ?? null));
  }
  room.setFront(here.filter((p) => p.mode === 'waiting').length);
  let atFront = 0;
  const loungers = new Set();
  for (const p of here) {
    if (!people.has(p.id)) {
      const person = new Person(p, scene);
      person.tag = makeTag(p);
      people.set(p.id, person);
      if (settled) {
        // Someone new comes in by the door.
        person.pos.set(room.door.x, room.door.y, room.door.z);
        person.placed = true;
        person.arriving = true;
      }
    }
    const person = people.get(p.id);
    person.info = p;
    person.mode = p.mode;
    person.doing = p.doing;
    person.desk = deskOf.get(p.id);
    if (p.mode !== 'waiting') person.slot = undefined;
    if (p.mode !== 'idle') {
      person.couch = null;
      person.strolling = 0;
    } else loungers.add(person);
  }
  if (rebuilt) for (const person of people.values()) person.couch = null;
  const free = room.lounge.filter((s) => ![...loungers].some((p) => p.couch === s));
  for (const p of here) {
    const person = people.get(p.id);
    let spot;
    if (p.mode === 'waiting') {
      // Whoever is there keeps their place as others come and go.
      if (person.slot === undefined) {
        const held = new Set([...people.values()].map((q) => q.slot));
        person.slot = 0;
        while (held.has(person.slot)) person.slot += 1;
      }
      spot = room.front[person.slot % room.front.length];
      atFront += 1;
    } else if (p.mode === 'idle') {
      person.couch ??= p.isBot && person.desk ? person.desk : (free.shift() ?? person.desk ?? room.coffee);
      spot = person.strolling ? person.spot : person.couch;
    } else if (p.mode === 'done' && person.desk) spot = person.desk.stand;
    else spot = person.desk ?? { ...room.coffee, x: room.coffee.x + 0.9 };
    // A room built anew has everyone in their place, but for who just came in.
    person.goTo(spot, room, rebuilt && !person.arriving);
    person.arriving = false;
    writeTag(person);
  }
  settled = true;
  // Several at once say it shortly: the count is in the corner.
  if (atFront > 2)
    for (const person of people.values())
      if (person.mode === 'waiting') person.tag.querySelector('.say').textContent = '!';

  const tally = (mode) => here.filter((p) => p.mode === mode).length;
  const [w, r, d] = [tally('waiting'), tally('working'), tally('done')];
  summary.replaceChildren(
    ...[
      [w, w === 1 ? 'needs you' : 'need you', 'waiting'],
      [r, 'working', 'working'],
      [d, 'done', 'done'],
    ]
      .filter(([n]) => n)
      .map(([n, text, tone]) =>
        Object.assign(document.createElement('button'), {
          className: `count ${tone}`,
          textContent: `${n} ${text}`,
          title: 'Show the next one',
          onclick: () => showNext(tone),
        }),
      ),
  );
  if (crowd.length > here.length)
    summary.append(
      Object.assign(document.createElement('span'), {
        className: 'count',
        textContent: `${crowd.length - here.length} at home`,
      }),
    );
  if (here.length && !w && !r && !d)
    summary.append(
      Object.assign(document.createElement('span'), { className: 'count', textContent: 'All quiet' }),
    );
  empty.hidden = here.length > 0;
  dirty = true;
};
// Each press goes to the next of them, and says who it is.
let shown = null;
const showNext = (mode) => {
  const those = [...people.values()].filter((p) => p.mode === mode);
  if (!those.length) return;
  const person = those[(those.findIndex((p) => p.id === shown) + 1) % those.length];
  shown = person.id;
  hovered = person.id;
  view.look(person.spot.x, person.spot.z, 2.6);
  dirty = true;
};
let settled = false;
let dirty = true;

// ── Names and speech ────────────────────────────────────────────────────────
const makeTag = (info) => {
  const tag = document.createElement('button');
  tag.className = 'tag';
  tag.innerHTML = '<span class="say"></span><span class="who"><i></i><b></b><em></em></span>';
  tag.onclick = () => open(info.id);
  tag.onfocus = () => (hovered = info.id);
  tag.onblur = () => (hovered = null);
  tags.append(tag);
  return tag;
};
const SAYS = { waiting: 'Needs you', done: 'Done' };
const writeTag = (person) => {
  const { tag, info } = person;
  tag.dataset.mode = info.mode;
  tag.style.setProperty('--tone', info.color);
  tag.querySelector('b').textContent = info.name;
  const doing =
    info.mode === 'working'
      ? (WORDS[person.doing] ?? 'Thinking')
      : info.mode === 'idle'
        ? ''
        : SAYS[info.mode];
  tag.querySelector('em').textContent = [info.tree || info.place, info.mode === 'working' ? doing : '']
    .filter(Boolean)
    .join(' · ');
  tag.querySelector('.say').textContent = SAYS[info.mode] ?? '';
  tag.setAttribute(
    'aria-label',
    [info.name, info.place, info.tree, doing || 'Resting'].filter(Boolean).join(', '),
  );
};
const open = (id) => qterm.ui.revealSession({ sessionId: id }).catch(console.error);

const spot = new THREE.Vector3();
const placeTags = () => {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  for (const person of people.values()) {
    spot.copy(person.rig.root.position);
    spot.y += TALL * SIZE;
    spot.project(camera);
    person.tag.style.transform = `translate(${(((spot.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - spot.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%)`;
    person.tag.classList.toggle('hover', hovered === person.id);
    person.tag.style.zIndex = hovered === person.id ? 9999 : Math.round((person.pos.x + person.pos.z) * 10);
  }
};

// ── The pointer ─────────────────────────────────────────────────────────────
const ray = new THREE.Raycaster();
let hovered = null;
let drag = null;
const hit = (e) => {
  const r = stage.getBoundingClientRect();
  ray.setFromCamera(
    new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2),
    camera,
  );
  const [first] = ray.intersectObjects(
    [...people.values()].map((p) => p.hit),
    false,
  );
  if (first) return first.object.userData.person;
  return null;
};
const groundAt = (e) => {
  const r = stage.getBoundingClientRect();
  ray.setFromCamera(
    new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2),
    camera,
  );
  const point = ray.ray.intersectPlane(FLOOR, new THREE.Vector3());
  return point && Math.hypot(point.x - room.W / 2, point.z - room.D / 2) < 40 ? point : null;
};
const FLOOR = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
// Drag turns and tips; with Shift, Space or another button it goes along.
let space = false;
stage.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.tag')) return;
  stage.focus({ preventScroll: true });
  drag = {
    x: e.clientX,
    y: e.clientY,
    button: e.button,
    along: e.button !== 0 || e.shiftKey || space,
    moved: false,
  };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  if (drag) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    drag.x = e.clientX;
    drag.y = e.clientY;
    stage.classList.add('dragging');
    if (drag.along) view.pan(-dx, -dy);
    else view.turn(-dx * 0.0062, dy * 0.0048);
    return;
  }
  if (e.target.closest?.('.tag')) return;
  const person = hit(e);
  hovered = person?.id ?? null;
  stage.classList.toggle('over', Boolean(person));
  dirty = true;
});
const letGo = (e) => {
  const was = drag;
  drag = null;
  stage.classList.remove('dragging');
  saveView();
  if (e.type !== 'pointerup' || !was || was.moved || was.button !== 0) return;
  const person = hit(e);
  if (person) {
    person.hop();
    open(person.id);
    return;
  }
  // A project's rug, from afar: go there. Up close, a click is only a click.
  const at = groundAt(e);
  const pod = at && room.pods.find((p) => at.x > p.x && at.x < p.x + p.w && at.z > p.z && at.z < p.z + p.d);
  if (pod && view.want.zoom < 1.5)
    view.look(
      pod.x + pod.w / 2,
      pod.z + pod.d / 2,
      Math.min(3, (Math.max(room.W, room.D) / Math.max(pod.w, pod.d)) * 0.62),
    );
};
stage.addEventListener('pointerup', letGo);
stage.addEventListener('pointercancel', letGo);
stage.addEventListener('contextmenu', (e) => e.preventDefault());
stage.addEventListener('pointerleave', () => {
  if (drag) return;
  hovered = null;
  dirty = true;
});
stage.addEventListener('dblclick', (e) => {
  if (!hit(e)) goHome();
});
stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    // A pinch arrives with ctrl held; a wheel moves in whole, large steps.
    const wheel = !e.ctrlKey && !e.deltaX && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 100;
    if (e.ctrlKey || wheel) view.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.011 : 0.0018)), groundAt(e));
    else if (e.shiftKey || e.altKey) view.turn(e.deltaX * 0.005, -e.deltaY * 0.004);
    else view.pan(e.deltaX, e.deltaY);
    saveView();
  },
  { passive: false },
);

const goHome = () => {
  view.home();
  saveView();
};
const actions = {
  left: () => view.turn(-Math.PI / 4),
  right: () => view.turn(Math.PI / 4),
  top: () =>
    view.want.pitch > 1.2 ? view.turn(0, HOME.pitch - view.want.pitch) : view.turn(0, 1.5 - view.want.pitch),
  in: () => view.zoom(1.35),
  out: () => view.zoom(1 / 1.35),
  home: goHome,
  fill: () => {
    // The app's sidebars out of the way, and back again.
    const filled = document.body.classList.toggle('filled');
    for (const side of ['left', 'right']) qterm.ui.setSidebar({ side, open: !filled }).catch(console.error);
    const button = document.querySelector('[data-do=fill]');
    button.title = filled ? 'Show the sidebars (F)' : 'Hide the sidebars (F)';
    button.setAttribute('aria-pressed', String(filled));
  },
};
document.getElementById('controls').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  actions[button.dataset.do]();
  saveView();
});
const keys = {
  ArrowLeft: () => view.turn(-0.16),
  ArrowRight: () => view.turn(0.16),
  ArrowUp: () => view.turn(0, 0.1),
  ArrowDown: () => view.turn(0, -0.1),
  '+': actions.in,
  '=': actions.in,
  '-': actions.out,
  0: actions.home,
  t: actions.top,
  f: actions.fill,
};
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ' && !e.target.closest('button')) {
    space = true;
    e.preventDefault();
  }
  const act = keys[e.key];
  if (!act) return;
  e.preventDefault();
  act();
  saveView();
});
addEventListener('keyup', (e) => {
  if (e.key === ' ') space = false;
});

// The angle is kept; where it was looking is not, as the room changes.
let saving = 0;
const saveView = () => {
  clearTimeout(saving);
  saving = setTimeout(() => {
    const { azimuth, pitch, zoom } = view.want;
    qterm.storage.set({ key: 'view', value: { azimuth, pitch, zoom } }).catch(() => {});
  }, 600);
};
new ResizeObserver(frame).observe(stage);

// ── Moving ──────────────────────────────────────────────────────────────────
let last = performance.now();
let skyAt = 0;
let strollAt = 14;
let clockAt = 0;
let lively = true;
let shadowAt = 0;
let wasMoving = true;

const stroll = () => {
  // Now and then someone gets up for a coffee.
  const resting = [...people.values()].filter(
    (p) => p.mode === 'idle' && !p.walking && !p.strolling && !p.info.isBot,
  );
  if (!resting.length || [...people.values()].some((p) => p.strolling)) return;
  const person = resting[(Math.random() * resting.length) | 0];
  person.strolling = 7;
  person.goTo(room.coffee, room);
};

const loop = (now) => {
  requestAnimationFrame(loop);
  const began = performance.now();
  const gap = (now - last) / 1000;
  // Nobody up and about: a sleeper's breath needs few frames.
  const looking = Boolean(drag) || !view.resting;
  if (!room || !inView || gap < (looking ? 1 / 70 : lively ? 1 / 32 : 1 / 13)) return;
  if (lively) keepUp(gap);
  const dt = Math.min(0.12, gap);
  last = now;
  const fireworks = TEST.fireworks ?? occasion(new Date()).fireworks;
  skyAt -= dt;
  if (skyAt <= 0) {
    skyAt = fireworks && !still.matches ? 1 / 20 : 30;
    light(fireworks && !still.matches ? 1 / 20 : 0);
    dirty = true;
  }
  clockAt -= dt;
  if (clockAt <= 0) {
    clockAt = 5;
    room.setClock(new Date());
  }
  if (!still.matches) {
    strollAt -= dt;
    if (strollAt <= 0) {
      strollAt = 16 + Math.random() * 24;
      stroll();
    }
  }
  if (view.update(dt, still.matches)) dirty = true;
  const [vx, vz] = [Math.sin(view.now.azimuth), Math.cos(view.now.azimuth)];
  if (room.showWalls(vx, vz, still.matches ? undefined : dt)) dirty = true;
  front.position.set(room.W / 2 + vx * 12, 10, room.D / 2 + vz * 12);
  const sitting = new Set();
  for (const person of people.values()) {
    if (person.strolling && !person.walking) {
      person.strolling -= dt;
      if (person.strolling <= 0) {
        person.strolling = 0;
        person.goTo(person.couch, room);
      }
    }
    if (person.update(dt, still.matches, view.now.azimuth)) dirty = true;
    const typing = person.mode === 'working' && !person.walking && person.desk;
    if (typing) sitting.add(person.desk);
  }
  for (const seats of room.seats.values())
    for (const seat of seats) {
      const open = sitting.has(seat);
      const to = open ? 0.3 : -Math.PI / 2 + 0.02;
      seat.angle ??= to;
      if (Math.abs(seat.angle - to) > 0.002) {
        seat.angle += (to - seat.angle) * Math.min(1, dt * 7);
        dirty = true;
      }
      seat.lid.rotation.x = seat.angle;
      const flicker = open ? 0.82 + 0.18 * Math.sin(now / 130 + seat.x * 9) * Math.sin(now / 410) : 0;
      seat.screenGlow.material.opacity = flicker * (0.1 + 0.32 * lamps);
    }
  lively =
    fireworks ||
    [...people.values()].some((p) => p.walking || p.mode !== 'idle' || p.strolling || p.jump > 0);
  // Shadows are only drawn again for what goes from place to place.
  shadowAt -= dt;
  const moving = [...people.values()].some((p) => p.walking || p.mode === 'waiting');
  if ((moving || wasMoving) && shadowAt <= 0) {
    renderer.shadowMap.needsUpdate = true;
    shadowAt = 1 / 15;
    wasMoving = moving;
  }
  if (!dirty) return;
  dirty = false;
  placeTags();
  finish.render(scene, camera);
  spent.push(performance.now() - began);
  if (spent.length > 90) spent.shift();
};
const spent = [];

// A Mac that can't keep up gets a softer picture rather than a slow one.
let late = 0;
const keepUp = (gap) => {
  late = gap > 1 / 18 && gap < 0.5 ? late + 1 : Math.max(0, late - 0.5);
  const ratio = renderer.getPixelRatio();
  if (late < 40 || ratio <= 1) return;
  late = 0;
  renderer.setPixelRatio(Math.max(1, ratio - 0.5));
  finish.setSize();
};

// ── Start ───────────────────────────────────────────────────────────────────
qterm.ready.then(async () => {
  const saved = await qterm.storage.get({ key: 'view' }).catch(() => null);
  if (saved && [saved.azimuth, saved.pitch, saved.zoom].every(Number.isFinite)) {
    const { azimuth, pitch, zoom } = saved;
    Object.assign(view.want, { azimuth, pitch, zoom });
  }
  await refresh();
  for (const name of [
    'session.created',
    'session.renamed',
    'session.removed',
    'session.status',
    'chat.status',
    'activity.changed',
    'project.added',
    'project.removed',
    'bot.job',
  ])
    qterm.events.on(name, refreshSoon);
  const nowDoing = (sessionId, kind) => {
    world.doing.set(sessionId, kind);
    const person = people.get(sessionId);
    if (!person) return;
    person.doing = kind;
    writeTag(person);
  };
  qterm.events.on('session.doing', ({ sessionId, doing }) => nowDoing(sessionId, DOING[doing] ?? null));
  qterm.events.on('agent.event', ({ sessionId, tool }) => world.told || nowDoing(sessionId, kindOf(tool)));
  // Whatever an event never told of.
  setInterval(() => document.hidden || refreshSoon(), 20_000);
  document.documentElement.dataset.ready = 'true';
  requestAnimationFrame(loop);
});
if (window.OFFICE_TEST)
  window.office = {
    finish,
    scene,
    spent,
    sky,
    people,
    view,
    actions,
    camera,
    get room() {
      return room;
    },
    renderer,
  };
