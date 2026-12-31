// Everyone in the room. A session is a little person in a hoodie of its
// project's colour, a bot a small robot in its own. Each is a handful of
// rounded shapes on joints, moved here by what it is doing.
import * as THREE from '../vendor/three.js';
import { RoundedBoxGeometry, mergeGeometries } from '../vendor/three.js';
import { SHADE } from './room.js';
import { of, stuff } from './materials.js';

export const SIZE = 1.32;
export const TALL = 1.62;
const SPEED = 2.3;
const HIP = 0.44;

export const hashOf = (text) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
};

const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
export const toHex = (css, fallback = '#8b8b99') => {
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = fallback;
  probe.fillStyle = css || fallback;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

const SKIN = ['#f8d8bf', '#efc199', '#dfa677', '#c78a5b', '#a86f47', '#8c5a3a'];
const HAIR = ['#2a211e', '#4b2f20', '#7c4a2a', '#b9793c', '#dcb06a', '#8c3b2b', '#5a5560', '#1f2430'];
const TROUSERS = ['#39415a', '#4a4540', '#2f3a3f', '#5b5570', '#6a5a48'];
const STYLES = ['short', 'bob', 'bun', 'curls', 'cap', 'beanie', 'tail', 'quiff', 'long', 'buzz'];
export const LOOKS = 60; // combinations told apart easily: style by skin

const paint = of;
const shapes = new Map();
const shape = (key, make) => {
  if (!shapes.has(key)) shapes.set(key, make());
  return shapes.get(key);
};
const ball = (r) => shape(`b${r}`, () => new THREE.SphereGeometry(r, 26, 18));
const dome = (r, down) =>
  shape(`d${r},${down}`, () => new THREE.SphereGeometry(r, 28, 18, 0, Math.PI * 2, 0, down));
const pill = (r, l) => shape(`p${r},${l}`, () => new THREE.CapsuleGeometry(r, l, 6, 14));
const block = (w, h, d, r) => shape(`k${w},${h},${d}`, () => new RoundedBoxGeometry(w, h, d, 4, r));
const ring = (r, t, arc = Math.PI * 2) =>
  shape(`r${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 8, 24, arc));
const tube = (a, b, h) => shape(`t${a},${b},${h}`, () => new THREE.CylinderGeometry(a, b, h, 24));

const part = (parent, geometry, color, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, paint(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
};
const joint = (parent, x, y, z) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
};
const glint = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
const darker = (color, by) =>
  `#${new THREE.Color(color).lerp(new THREE.Color('#15131a'), by).getHexString()}`;
const lighter = (color, by) =>
  `#${new THREE.Color(color).lerp(new THREE.Color('#ffffff'), by).getHexString()}`;

const Z = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.font = '700 52px -apple-system, "SF Pro Rounded", system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(40,36,60,.55)';
  ctx.lineWidth = 7;
  ctx.strokeText('z', 32, 32);
  ctx.fillText('z', 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const hairOn = (head, style, color, hoodie) => {
  const cap = (down = 1.35, r = 0.318) => {
    const m = part(head, dome(r, down), color, 0, 0.02, -0.012);
    m.rotation.x = -0.46;
    return m;
  };
  if (style === 'short') {
    cap(1.42);
    const f = part(head, ball(0.12), color, 0.07, 0.225, 0.185);
    f.scale.set(1.5, 0.6, 0.72);
    f.rotation.set(0.5, 0, -0.22);
  } else if (style === 'buzz') cap(1.3, 0.308);
  else if (style === 'quiff') {
    cap(1.4);
    const q = part(head, ball(0.15), color, 0, 0.3, 0.13);
    q.scale.set(1.25, 0.85, 0.9);
    q.rotation.x = -0.4;
  } else if (style === 'bob' || style === 'long') {
    cap(1.5, 0.326);
    const long = style === 'long';
    const fringe = part(head, ball(0.12), color, -0.07, 0.215, 0.195);
    fringe.scale.set(1.6, 0.6, 0.66);
    fringe.rotation.set(0.5, 0, 0.2);
    const back = part(head, ball(0.3), color, 0, long ? -0.17 : -0.07, -0.1);
    back.scale.set(1.09, long ? 1.25 : 0.95, 0.72);
    for (const s of [-1, 1])
      part(head, pill(0.07, long ? 0.24 : 0.12), color, s * 0.275, long ? -0.12 : -0.06, 0.03);
  } else if (style === 'bun') {
    cap(1.45);
    part(head, ball(0.125), color, 0, 0.36, -0.1);
  } else if (style === 'tail') {
    cap(1.45);
    const t = part(head, pill(0.085, 0.22), color, 0, 0.02, -0.38);
    t.rotation.x = 0.42;
    part(head, ring(0.07, 0.025), `knit:${hoodie}`, 0, 0.15, -0.3);
  } else if (style === 'curls') {
    for (let i = 0; i < 17; i += 1) {
      const a = i * 2.4;
      const up = 1 - (i / 17) * 0.98;
      const r = Math.sqrt(1 - up * up) * 0.29;
      const z = Math.sin(a) * r - 0.05;
      part(head, ball(0.115), color, Math.cos(a) * r, 0.05 + up * 0.26, Math.min(z, 0.17 + up * 0.03));
    }
  } else {
    // Something on the head, and a little hair out from under it.
    const under = part(head, dome(0.311, 1.72), color, 0, 0.01, -0.02);
    under.rotation.x = -0.38;
    const wear = `${style === 'cap' ? 'weave' : 'knit'}:${darker(hoodie, 0.28)}`;
    const top = part(head, dome(0.332, 1.32), wear, 0, 0.045, -0.01);
    top.rotation.x = -0.16;
    if (style === 'cap') {
      const peak = part(head, tube(0.2, 0.2, 0.025), wear, 0, 0.125, 0.29);
      peak.scale.set(1.05, 1, 0.85);
      peak.rotation.x = 0.14;
    } else {
      const band = part(head, ring(0.3, 0.047), `knit:${lighter(hoodie, 0.25)}`, 0, 0.115, 0.0);
      band.rotation.x = Math.PI / 2 - 0.16;
      part(head, ball(0.07), `carpet:${lighter(hoodie, 0.5)}`, 0, 0.4, -0.06);
    }
  }
};

const buildPerson = (look, hash, color) => {
  const root = new THREE.Group();
  const body = joint(root, 0, HIP, 0);
  const tone = SKIN[(look * 5 + (hash >>> 3)) % SKIN.length];
  const hair = 'hair:' + HAIR[(hash >>> 7) % HAIR.length];
  const trousers = 'denim:' + TROUSERS[(hash >>> 11) % TROUSERS.length];
  const skin = `skin:${tone}`;
  const hoodie = `knit:${color}`;
  const rib = `knit:${darker(color, 0.14)}`;

  const torso = part(
    body,
    shape(
      'torso',
      () =>
        new THREE.LatheGeometry(
          new THREE.SplineCurve(
            [
              [0, -0.05],
              [0.19, -0.04],
              [0.235, 0.06],
              [0.22, 0.24],
              [0.165, 0.38],
              [0.07, 0.44],
              [0, 0.44],
            ].map(([x, y]) => new THREE.Vector2(x, y)),
          ).getPoints(24),
          28,
        ),
    ),
    hoodie,
  );
  torso.scale.z = 0.86;
  const hood = part(body, ring(0.13, 0.056), rib, 0, 0.385, -0.02);
  hood.rotation.x = Math.PI / 2 - 0.25;
  part(body, block(0.22, 0.1, 0.05, 0.024), rib, 0, 0.075, 0.182);

  const head = joint(body, 0, 0.7, 0);
  part(head, ball(0.3), skin).scale.set(1, 0.96, 0.95);
  for (const s of [-1, 1]) part(head, ball(0.055), skin, s * 0.295, -0.02, 0);
  hairOn(head, STYLES[look % STYLES.length], hair, color);
  for (const s of [-1, 1]) {
    const brow = part(head, pill(0.011, 0.055), hair, s * 0.118, 0.085, 0.268);
    brow.rotation.set(0.25, 0, Math.PI / 2 + s * 0.14);
    // The hood's strings.
    const string = part(body, pill(0.009, 0.1), '#f3eee4', s * 0.052, 0.262, 0.186);
    string.rotation.x = -0.3;
  }
  const hem = part(body, ring(0.2, 0.034), rib, 0, -0.005, 0);
  hem.rotation.x = Math.PI / 2;
  hem.scale.y = 0.88;
  part(head, ball(0.024), skin, 0, -0.04, 0.29);
  const eyes = [-1, 1].map((s) => {
    const e = part(head, ball(0.04), 'glaze:#1d171b', s * 0.115, -0.005, 0.262);
    e.scale.set(0.9, 1.25, 0.5);
    part(e, ball(0.013), glint, -0.012, 0.016, 0.036).castShadow = false;
    return e;
  });
  const lids = [-1, 1].map((s) => {
    const l = part(head, ring(0.042, 0.011, Math.PI), '#231d22', s * 0.115, 0.012, 0.272);
    l.rotation.z = Math.PI;
    l.visible = false;
    return l;
  });
  const flush = `skin:#${new THREE.Color(tone).lerp(new THREE.Color('#ee6a55'), 0.2).getHexString()}`;
  for (const s of [-1, 1])
    part(head, ball(0.045), flush, s * 0.176, -0.088, 0.209).scale.set(1.05, 0.66, 0.24);
  const smile = part(head, ring(0.042, 0.01, Math.PI), '#7a2f33', 0, -0.082, 0.276);
  smile.rotation.z = Math.PI;
  const laugh = part(head, ball(0.05), '#7a2f33', 0, -0.1, 0.262);
  laugh.scale.set(1, 0.8, 0.4);
  laugh.visible = false;

  const arms = [-1, 1].map((s) => {
    const a = joint(body, s * 0.215, 0.335, 0);
    part(a, pill(0.062, 0.2), hoodie, 0, -0.13, 0);
    part(a, ring(0.05, 0.022), rib, 0, -0.235, 0).rotation.x = Math.PI / 2;
    part(a, ball(0.058), skin, 0, -0.295, 0).scale.set(0.85, 1.1, 1);
    part(a, pill(0.02, 0.03), skin, -s * 0.03, -0.285, 0.045).rotation.x = 0.5;
    return a;
  });
  const legs = [-1, 1].map((s) => {
    const l = joint(root, s * 0.1, HIP, 0);
    part(l, pill(0.078, 0.22), trousers, 0, -0.16, 0);
    part(l, block(0.14, 0.1, 0.23, 0.045), 'weave:#ece7dd', 0, -0.38, 0.035);
    part(l, block(0.15, 0.032, 0.245, 0.014), 'plastic:#fbfaf7', 0, -0.42, 0.036);
    return l;
  });
  return { root, body, head, arms, legs, eyes, lids, smile, laugh };
};

const buildRobot = (color) => {
  const root = new THREE.Group();
  const body = joint(root, 0, HIP, 0);
  const shell = stuff('paint', lighter(color, 0.08), { roughness: 0.28 });
  part(body, block(0.42, 0.42, 0.36, 0.14), shell, 0, 0.16, 0);
  part(body, block(0.2, 0.12, 0.03, 0.014), darker(color, 0.4), 0, 0.17, 0.18);
  const heart = part(
    body,
    ball(0.028),
    new THREE.MeshBasicMaterial({ color: '#8ff0c4', toneMapped: false }),
    0,
    0.17,
    0.2,
  );
  heart.castShadow = false;
  part(body, tube(0.07, 0.07, 0.1), 'metal:#9ba0aa', 0, 0.4, 0);
  const head = joint(body, 0, 0.7, 0);
  part(head, block(0.66, 0.5, 0.48, 0.16), shell);
  part(head, block(0.54, 0.34, 0.05, 0.024), 'glaze:#12141c', 0, -0.01, 0.228);
  part(head, tube(0.014, 0.014, 0.16), 'metal:#9ba0aa', 0, 0.32, 0);
  const light = new THREE.MeshBasicMaterial({ color: '#8fe9ff', toneMapped: false });
  part(head, ball(0.05), light, 0, 0.42, 0);
  for (const s of [-1, 1])
    part(head, tube(0.09, 0.09, 0.07), darker(color, 0.25), s * 0.345, 0, 0).rotation.z = Math.PI / 2;
  const eyes = [-1, 1].map((s) => {
    const e = part(head, pill(0.036, 0.05), light, s * 0.115, 0.015, 0.25);
    e.scale.z = 0.4;
    e.castShadow = false;
    return e;
  });
  const lids = [-1, 1].map((s) => {
    const l = part(head, ring(0.05, 0.013, Math.PI), light, s * 0.115, 0.02, 0.258);
    l.rotation.z = Math.PI;
    l.visible = false;
    return l;
  });
  const smile = part(head, ring(0.045, 0.011, Math.PI), light, 0, -0.075, 0.258);
  smile.rotation.z = Math.PI;
  const arms = [-1, 1].map((s) => {
    const a = joint(body, s * 0.26, 0.3, 0);
    part(a, pill(0.045, 0.2), 'metal:#9ba0aa', 0, -0.12, 0);
    part(a, ball(0.075), shell, 0, -0.28, 0);
    return a;
  });
  const legs = [-1, 1].map((s) => {
    const l = joint(root, s * 0.12, HIP, 0);
    part(l, pill(0.05, 0.2), 'metal:#9ba0aa', 0, -0.15, 0);
    part(l, block(0.18, 0.12, 0.26, 0.055), darker(color, 0.25), 0, -0.375, 0.03);
    return l;
  });
  return { root, body, head, arms, legs, eyes, lids, smile, laugh: null, own: [light, heart.material] };
};

// What moves together is drawn together: a joint's pieces, by material. A
// crowd would otherwise be thousands of small things.
const fuse = (rig) => {
  const apart = new Set([...rig.eyes, ...rig.lids, rig.smile, rig.laugh]);
  const made = [];
  for (const j of [rig.body, rig.head, ...rig.arms, ...rig.legs]) {
    const by = new Map();
    for (const o of j.children)
      if (o.isMesh && o.material.userData.stuff && !apart.has(o))
        by.set(o.material, [...(by.get(o.material) ?? []), o]);
    for (const [material, list] of by) {
      if (list.length < 2) continue;
      const parts = list.map((o) => {
        o.updateMatrix();
        const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
        for (const name of Object.keys(g.attributes))
          if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
        return g;
      });
      const geometry = mergeGeometries(parts);
      for (const g of parts) g.dispose();
      for (const o of list) o.removeFromParent();
      part(j, geometry, material);
      made.push(geometry);
    }
  }
  return made;
};

const HIT = new THREE.CapsuleGeometry(0.42, 0.8, 4, 8).translate(0, 0.8, 0);
const SPOT = new THREE.PlaneGeometry(1, 1);
const TURN = Math.PI * 2;

export class Person {
  constructor(info, scene) {
    const hash = hashOf(info.id);
    this.id = info.id;
    this.rig = info.isBot ? buildRobot(toHex(info.color)) : buildPerson(info.look, hash, toHex(info.color));
    this.fused = fuse(this.rig);
    const { root, head, arms } = this.rig;
    root.scale.setScalar(SIZE);
    this.hit = new THREE.Mesh(HIT);
    this.hit.visible = false;
    this.hit.userData.person = this;
    root.add(this.hit);

    // Worn for the tool in hand, as the app's own bots do.
    this.wear = {
      round: joint(head, 0, 0, 0),
      shades: joint(head, 0, 0, 0),
      phones: joint(head, 0, 0, 0),
      mug: joint(arms[1], 0, -0.3, 0.06),
    };
    const front = info.isBot ? 0.29 : 0.285;
    for (const s of [-1, 1]) {
      part(this.wear.round, ring(0.082, 0.014), 'plastic:#2b2430', s * 0.115, 0, front);
      part(this.wear.shades, block(0.19, 0.12, 0.03, 0.014), 'glaze:#121016', s * 0.108, 0.005, front);
      part(
        this.wear.phones,
        tube(0.105, 0.105, 0.075),
        'plastic:#2b2430',
        s * (info.isBot ? 0.385 : 0.325),
        -0.01,
        0,
      ).rotation.z = Math.PI / 2;
    }
    part(this.wear.round, block(0.07, 0.016, 0.016, 0.006), 'plastic:#2b2430', 0, 0.01, front);
    part(this.wear.shades, block(0.4, 0.028, 0.028, 0.012), 'glaze:#121016', 0, 0.055, front - 0.004);
    part(this.wear.phones, ring(info.isBot ? 0.38 : 0.345, 0.024, Math.PI), 'plastic:#2b2430', 0, 0, 0);
    part(this.wear.mug, tube(0.055, 0.048, 0.11), 'glaze:#f4efe6');
    part(this.wear.mug, tube(0.047, 0.047, 0.004), 'glaze:#3a2417', 0, 0.055, 0);
    for (const w of Object.values(this.wear)) w.visible = false;

    this.zs = [0, 1, 2].map(() => {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: Z,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      s.visible = false;
      scene.add(s);
      return s;
    });
    this.shadow = new THREE.Mesh(
      SPOT,
      new THREE.MeshBasicMaterial({ map: SHADE, transparent: true, depthWrite: false, opacity: 0.6 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.renderOrder = 1;
    scene.add(root, this.shadow);

    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.steps = [];
    this.phase = (hash % 1000) / 50;
    this.blink = 1 + (hash % 30) / 10;
    this.placed = false;
    this.sit = 0;
    // Where every joint is, eased toward where it should be.
    this.now = {
      armL: 0,
      armR: 0,
      outL: 0.12,
      outR: 0.12,
      legL: 0,
      legR: 0,
      nod: 0,
      look: 0,
      tip: 0,
      lean: 0,
    };
  }

  get walking() {
    return this.steps.length > 0;
  }

  goTo(spot, room, instantly) {
    const same = this.spot && Math.hypot(this.spot.x - spot.x, this.spot.z - spot.z) < 0.05;
    this.spot = spot;
    if (instantly || !this.placed) {
      this.pos.set(spot.x, spot.y, spot.z);
      this.yaw = spot.yaw ?? 0;
      this.sit = spot.seat ? 1 : 0;
      this.steps = [];
      this.placed = true;
    } else if (!same) {
      this.steps = room.path(this.pos, spot);
      // A long way is hurried: nobody takes more than some five seconds.
      let long = 0;
      let at = this.pos;
      for (const s of this.steps) {
        long += Math.hypot(s.x - at.x, s.z - at.z);
        at = s;
      }
      this.speed = Math.max(SPEED, long / 5);
    }
  }

  hop() {
    this.jump = 0.5;
  }

  dispose() {
    this.rig.root.removeFromParent();
    this.shadow.removeFromParent();
    this.shadow.material.dispose();
    for (const z of this.zs) {
      z.removeFromParent();
      z.material.dispose();
    }
    for (const m of this.rig.own ?? []) m.dispose();
    for (const g of this.fused) g.dispose();
  }

  update(dt, still, viewer) {
    const { pos, rig, now } = this;
    this.phase += dt;
    const t = this.phase;
    const to = {
      armL: 0,
      armR: 0,
      outL: 0.12,
      outR: 0.12,
      legL: 0,
      legR: 0,
      nod: 0,
      look: 0,
      tip: 0,
      lean: 0,
    };
    let hop = 0;
    let yaw = this.yaw;
    let wear = null;
    let asleep = false;
    let glad = false;
    let quick = 10;
    const seated = !this.walking && this.spot?.seat;

    if (this.walking) {
      const next = this.steps[0];
      const dx = next.x - pos.x;
      const dz = next.z - pos.z;
      const gap = Math.hypot(dx, dz);
      const move = this.speed * dt;
      if (gap <= move) {
        pos.x = next.x;
        pos.z = next.z;
        this.steps.shift();
      } else {
        pos.x += (dx / gap) * move;
        pos.z += (dz / gap) * move;
      }
      if (gap > 0.01) yaw = Math.atan2(dx, dz);
      this.stride = (this.stride ?? 0) + dt * 10 * Math.min(1.7, this.speed / SPEED);
      const s = Math.sin(this.stride);
      Object.assign(to, {
        legL: s * 0.75,
        legR: -s * 0.75,
        armL: -s * 0.6,
        armR: this.carrying ? -1.15 : s * 0.6,
        lean: 0.07,
      });
      hop = Math.abs(Math.cos(this.stride)) * 0.045;
      quick = 26;
    } else if (this.spot) {
      // Whoever has something to say turns to the viewer.
      yaw = this.spot.facing ? viewer : (this.spot.yaw ?? 0);
      if (seated) to.legL = to.legR = -1.42;
      if (this.mode === 'working') {
        const key = (n) => (Math.sin(t * 17 + n) > 0.2 ? 0.12 : 0);
        const pause = Math.sin(t * 0.7) > 0.82; // a thought, now and then
        Object.assign(to, {
          armL: -1.02 - (pause ? 0 : key(0)),
          armR: -1.02 - (pause ? 0 : key(2.4)),
          outL: -0.12,
          outR: -0.12,
          nod: pause ? -0.1 : 0.14,
          look: pause ? 0.35 : Math.sin(t * 0.9) * 0.1,
          lean: 0.06,
        });
        wear = { search: 'round', command: 'shades', tool: 'phones' }[this.doing] ?? null;
        quick = 22;
      } else if (this.mode === 'waiting') {
        Object.assign(to, { armR: -0.1, outR: 2.55 + Math.sin(t * 9) * 0.32, tip: Math.sin(t * 2) * 0.06 });
        const beat = t % 2.2;
        if (beat < 0.45) hop = Math.sin((beat / 0.45) * Math.PI) * 0.2;
        glad = true;
        quick = 18;
      } else if (this.mode === 'done') {
        Object.assign(to, {
          outL: 2.65 + Math.sin(t * 6) * 0.15,
          outR: 2.65 - Math.sin(t * 6) * 0.15,
          nod: -0.08,
        });
        hop = Math.abs(Math.sin(t * 3)) * 0.07;
        glad = true;
      } else if (this.strolling) {
        const sip = t % 3 < 0.9;
        Object.assign(to, { armR: sip ? -2.1 : -1.15, outR: sip ? -0.25 : 0, nod: sip ? -0.12 : 0 });
        this.carrying = true;
      } else {
        asleep = true;
        this.carrying = false;
        const breath = Math.sin(t * 1.5);
        Object.assign(to, {
          nod: 0.27 + breath * 0.03,
          tip: 0.16 * (Math.sin(this.id.length + t * 0.05) > 0 ? 1 : -1),
          armL: -0.55,
          armR: -0.55,
          outL: -0.1,
          outR: -0.1,
          lean: breath * 0.012 - (seated ? 0.05 : 0),
        });
        quick = 4;
      }
    }
    if (still) {
      hop = 0;
      if (this.walking) {
        // No walking about: just there.
        pos.set(this.spot.x, this.spot.y, this.spot.z);
        this.steps = [];
      }
    }
    if (this.jump > 0) {
      this.jump -= dt;
      hop += Math.sin((1 - Math.max(0, this.jump) / 0.5) * Math.PI) * 0.35;
    }

    const ease = still ? 1 : 1 - Math.exp(-dt * quick);
    for (const k of Object.keys(now)) now[k] += (to[k] - now[k]) * ease;
    this.sit += ((seated ? 1 : 0) - this.sit) * (still ? 1 : 1 - Math.exp(-dt * 8));
    let turn = (yaw - this.yaw) % TURN;
    if (turn > Math.PI) turn -= TURN;
    if (turn < -Math.PI) turn += TURN;
    this.yaw += turn * (still ? 1 : 1 - Math.exp(-dt * 11));

    // The seat's height is where the hips go.
    const ground = 0.03;
    const floor =
      this.walking || !this.spot
        ? ground
        : this.spot.seat
          ? ground + (this.spot.seat - HIP * SIZE - ground) * this.sit
          : ground;
    pos.y += (floor - pos.y) * (still || !this.settledOnce ? 1 : Math.min(1, dt * 12));
    this.settledOnce = true;

    rig.root.position.set(pos.x, pos.y + hop, pos.z);
    rig.root.rotation.y = this.yaw;
    rig.body.rotation.x = now.lean;
    rig.arms[0].rotation.set(now.armL, 0, -now.outL);
    rig.arms[1].rotation.set(now.armR, 0, now.outR);
    rig.legs[0].rotation.x = now.legL;
    rig.legs[1].rotation.x = now.legR;
    rig.head.rotation.set(now.nod, now.look, now.tip);
    const breath = asleep ? 1 + Math.sin(t * 1.5) * 0.018 : 1;
    rig.body.scale.set(breath, breath, breath);

    this.blink -= dt;
    if (this.blink < 0) this.blink = 2 + Math.random() * 3.5;
    const shut = asleep || this.blink < 0.12;
    rig.eyes.forEach((e) => (e.visible = !shut));
    rig.lids.forEach((l) => (l.visible = shut));
    if (rig.laugh) {
      rig.laugh.visible = glad;
      rig.smile.visible = !glad;
    }
    this.wear.round.visible = wear === 'round';
    this.wear.shades.visible = wear === 'shades';
    this.wear.phones.visible = wear === 'phones';
    this.wear.mug.visible = Boolean(this.carrying);

    this.zs.forEach((z, i) => {
      const k = (t * 0.28 + i / 3) % 1;
      z.visible = asleep && !still && this.sit > 0.9;
      z.position.set(pos.x + 0.22 + k * 0.3, pos.y + 1.55 + k * 0.62, pos.z - 0.1 - k * 0.22);
      z.scale.setScalar(0.13 + k * 0.17);
      z.material.opacity = Math.sin(k * Math.PI) * 0.75;
    });
    this.shadow.visible = !seated;
    this.shadow.position.set(pos.x, 0.052, pos.z);
    this.shadow.scale.setScalar(0.95 - hop);
    return !still;
  }
}
