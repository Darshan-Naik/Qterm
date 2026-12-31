// The room: built for the projects and people in it, and built again when
// those change. One unit is about a character's height.
import * as THREE from '../vendor/three.js';
import { boards, of, screen } from './materials.js';
import { RoundedBoxGeometry, mergeGeometries } from '../vendor/three.js';

const WALL = 3.1;
const CELL = 0.3;

const geometries = new Map();
const boxGeometry = (w, h, d, r) => {
  const key = [w, h, d, r].map((n) => n.toFixed(3)).join();
  if (!geometries.has(key))
    geometries.set(
      key,
      r > 0
        ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
        : new THREE.BoxGeometry(w, h, d),
    );
  return geometries.get(key);
};

const paint = of;

const SHADE_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

const radial = (inner, outer = 'rgba(255,255,255,0)') => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
export const GLOW = radial('rgba(255,255,255,1)');
export const SHADE = radial('rgba(0,0,0,0.55)', 'rgba(0,0,0,0)');

// A leaf on its stem: up from the pot, out and over along +z.
let leafGeometry;
const leafShape = () => {
  if (leafGeometry) return leafGeometry;
  const at = [];
  const index = [];
  const steps = 12;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const blade = Math.max(0, (t - 0.28) / 0.72);
    const w = t < 0.28 ? 0.012 : 0.012 + 0.17 * Math.sin(Math.min(1, blade * 1.02) * Math.PI) ** 0.75;
    const y = 1.15 * t - 0.62 * t ** 2.6;
    const z = 0.1 * t + 0.72 * t ** 1.9;
    for (const s of [-1, -0.5, 0, 0.5, 1]) at.push(s * w, y + Math.abs(s) * w * 0.32, z);
    if (i < steps)
      for (let k = 0; k < 4; k += 1) {
        const p = i * 5 + k;
        index.push(p, p + 5, p + 1, p + 1, p + 5, p + 6);
      }
  }
  // Both faces, so it is lit from either side.
  const n = at.length / 3;
  const back = index.map((v) => v + n);
  for (let i = 0; i < back.length; i += 3) [back[i], back[i + 1]] = [back[i + 1], back[i]];
  leafGeometry = new THREE.BufferGeometry();
  leafGeometry.setAttribute('position', new THREE.Float32BufferAttribute([...at, ...at], 3));
  leafGeometry.setIndex([...index, ...back]);
  leafGeometry.computeVertexNormals();
  return leafGeometry;
};

let floorMaterial;
let screenTexture;

// A project's name, woven into the edge of its rug.
const lettering = (text, color) => {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '600 60px -apple-system, "SF Pro Rounded", system-ui, sans-serif';
  ctx.font = font;
  c.width = Math.ceil(ctx.measureText(text).width) + 16;
  c.height = 84;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, 8, 44);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { texture: t, ratio: c.width / c.height };
};

const LOUNGE = '__lounge';
const FRONT = '__front';

// Everything on the floor is laid in rows. Of the ways to do that, the one
// that leaves the smallest room, so everyone is as large as can be.
export const planRoom = (pods, aspect = 1.6) => {
  const sized = pods.map((pod) => {
    const cols = pod.desks <= 3 ? pod.desks : pod.desks <= 8 ? Math.ceil(pod.desks / 2) : 4;
    const rows = Math.ceil(pod.desks / cols);
    return { ...pod, cols, rows, w: cols * 2.1 + 0.5, d: rows * 2.55 + 0.85 };
  });
  const parts = [
    ...sized,
    { id: LOUNGE, w: 6.5, d: 5.75 },
    { id: FRONT, w: pods.length > 7 ? 5.6 : 4, d: pods.length > 7 ? 5.4 : 3.9 },
  ];
  const left = 1.75;
  const gap = 0.75;
  const lay = (limit) => {
    let [x, z, deep, right] = [left, 1.25, 0, 0];
    const at = parts.map((p) => {
      if (x > left && x + p.w > left + limit) {
        x = left;
        z += deep + gap;
        deep = 0;
      }
      const spot = { ...p, x, z };
      x += p.w + gap;
      deep = Math.max(deep, p.d);
      right = Math.max(right, x - gap);
      return spot;
    });
    return { at, W: right + 0.75, D: Math.max(8.6, z + deep + 0.45) };
  };
  let best = null;
  for (let limit = 6.5; limit < 60; limit += 0.5) {
    const plan = lay(limit);
    // How far back the camera has to stand to see all of it in this window.
    const across = plan.W * 0.88 + plan.D * 0.48;
    const high = (plan.W * 0.48 + plan.D * 0.88) * 0.58 + WALL * 0.6;
    const cost = Math.max(across / aspect, high) + (across / aspect + high) * 0.05;
    if (!best || cost < best.cost - 0.001) best = { ...plan, cost };
  }
  // A row that is short of the wall is spread along it.
  for (const z of new Set(best.at.map((p) => p.z))) {
    const row = best.at.filter((p) => p.z === z);
    const end = row.at(-1);
    const spare = best.W - 0.75 - (end.x + end.w);
    row.forEach((p, i) => (p.x += row.length > 1 ? (spare * i) / (row.length - 1) : 0));
  }
  return {
    W: best.W,
    D: best.D,
    pods: best.at.filter((p) => p.id !== LOUNGE && p.id !== FRONT),
    lounge: best.at.find((p) => p.id === LOUNGE),
    front: best.at.find((p) => p.id === FRONT),
  };
};

export const buildRoom = (plan, sky, dress) => {
  const { W, D } = plan;
  const group = new THREE.Group();
  const own = []; // what to let go of with the room
  const seats = new Map(); // pod id → seats
  const glows = []; // lamps, by how dark it is
  const lampLights = [];
  const cols = Math.ceil(W / CELL);
  const rows = Math.ceil(D / CELL);
  const blocked = new Uint8Array(cols * rows);

  const block = (x0, z0, x1, z1, pad = 0.16) => {
    for (
      let j = Math.max(0, Math.floor((z0 - pad) / CELL));
      j <= Math.min(rows - 1, Math.floor((z1 + pad) / CELL));
      j += 1
    )
      for (
        let i = Math.max(0, Math.floor((x0 - pad) / CELL));
        i <= Math.min(cols - 1, Math.floor((x1 + pad) / CELL));
        i += 1
      )
        blocked[j * cols + i] = 1;
  };
  // Each wall is a thing of its own, so that it can get out of the way.
  const walls = Object.fromEntries(
    [
      ['north', 0, 0, 0, [0, 1]],
      ['west', 0, 0, 0, [1, 0]],
      ['south', W, D, Math.PI, [0, -1]],
      ['east', W, 0, -Math.PI / 2, [-1, 0]],
    ].map(([id, x, z, turn, inward]) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = turn;
      g.userData.moves = true;
      g.userData.inward = inward;
      group.add(g);
      return [id, g];
    }),
  );
  let into = group; // what is being built onto
  const add = (geometry, material, x, y, z, parent = into) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  // x, z are the middle; y is the underside.
  const box = (w, h, d, color, x, y, z, r = 0.05, parent = into) =>
    add(boxGeometry(w, h, d, r), paint(color), x, y + h / 2, z, parent);
  const tube = (r0, r1, h, color, x, y, z, parent = into) => {
    const g = new THREE.CylinderGeometry(r0, r1, h, 24);
    own.push(g);
    return add(g, paint(color), x, y + h / 2, z, parent);
  };
  const glow = (color, size, x, y, z, strength = 1, flat = false) => {
    const look = {
      map: GLOW,
      color,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0,
      toneMapped: false,
    };
    let thing;
    if (flat) {
      const g = new THREE.PlaneGeometry(size, size);
      own.push(g);
      thing = new THREE.Mesh(g, new THREE.MeshBasicMaterial(look));
      thing.rotation.x = -Math.PI / 2;
    } else {
      thing = new THREE.Sprite(new THREE.SpriteMaterial(look));
      thing.scale.setScalar(size);
    }
    thing.position.set(x, y, z);
    own.push(thing.material);
    into.add(thing);
    glows.push({ material: thing.material, strength });
  };

  // ── Floor and walls ───────────────────────────────────────────────────────
  floorMaterial ??= boards();
  const floorShape = new THREE.Shape();
  const R = 0.05;
  floorShape
    .moveTo(0, 0)
    .lineTo(W, 0)
    .lineTo(W, D - R)
    .quadraticCurveTo(W, D, W - R, D)
    .lineTo(0, D)
    .lineTo(0, 0);
  const floorGeometry = new THREE.ShapeGeometry(floorShape, 12);
  own.push(floorGeometry);
  const floor = new THREE.Mesh(floorGeometry, floorMaterial);
  floor.rotation.x = Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);
  const slab = new THREE.ExtrudeGeometry(floorShape, { depth: 0.34, bevelEnabled: false, curveSegments: 12 });
  own.push(slab);
  const slabMesh = add(slab, paint('wood:#a87d55'), 0, -0.012, 0);
  slabMesh.rotation.x = Math.PI / 2;
  slabMesh.castShadow = false;

  const wallPaint = paint('plaster:#ece4d6');
  const trim = paint('#f7f3ea');
  const T = 0.22;
  // A wall with windows, along x from its own corner, open toward +z.
  const windowWall = (parent, length, sunlit) => {
    into = parent;
    const windows = [];
    const count = Math.max(2, Math.floor((length - 1.4) / 3.5));
    const pitch = (length - 1) / count;
    for (let i = 0; i < count; i += 1)
      windows.push({ x: 0.5 + pitch * (i + 0.5), w: Math.min(2.6, pitch - 0.8), y: 0.95, h: 1.6 });
    const wall = new THREE.Shape();
    wall
      .moveTo(-T, 0)
      .lineTo(length + T, 0)
      .lineTo(length + T, WALL)
      .lineTo(-T, WALL)
      .lineTo(-T, 0);
    for (const o of windows) {
      const hole = new THREE.Path();
      hole
        .moveTo(o.x - o.w / 2, o.y)
        .lineTo(o.x - o.w / 2, o.y + o.h)
        .lineTo(o.x + o.w / 2, o.y + o.h)
        .lineTo(o.x + o.w / 2, o.y)
        .lineTo(o.x - o.w / 2, o.y);
      wall.holes.push(hole);
    }
    const geometry = new THREE.ExtrudeGeometry(wall, { depth: T, bevelEnabled: false });
    own.push(geometry);
    add(geometry, wallPaint, 0, 0, -T).castShadow = false;
    // The sun comes past this wall whether or not it is being shown.
    if (sunlit) {
      const shade = add(geometry, SHADE_ONLY, 0, 0, 0, group);
      shade.rotation.copy(parent.rotation);
      shade.position.set(0, 0, -T).applyEuler(parent.rotation).add(parent.position);
    }
    box(length + 2 * T, 0.09, T + 0.08, trim, length / 2, WALL, -T / 2, 0.03);
    box(length, 0.16, 0.05, trim, length / 2, 0, 0.025, 0.01);
    windows.forEach((o, i) => {
      const g = new THREE.PlaneGeometry(o.w, o.h);
      const uv = g.attributes.uv;
      const from = (o.x - o.w / 2) / length;
      const to = (o.x + o.w / 2) / length;
      for (let k = 0; k < uv.count; k += 1) uv.setX(k, from + uv.getX(k) * (to - from));
      const glass = new THREE.MeshBasicMaterial({ map: sky.texture, toneMapped: false, fog: false });
      own.push(g, glass);
      const pane = new THREE.Mesh(g, glass);
      pane.position.set(o.x, o.y + o.h / 2, -T + 0.03);
      into.add(pane);
      const { y } = o;
      box(o.w + 0.16, 0.08, 0.14, trim, o.x, y - 0.08, 0.02, 0.02);
      box(o.w + 0.16, 0.08, 0.1, trim, o.x, y + o.h, 0.01, 0.02);
      for (const side of [-1, 1]) box(0.08, o.h, 0.1, trim, o.x + (side * (o.w + 0.08)) / 2, y, 0.01, 0.02);
      box(0.05, o.h, 0.05, trim, o.x, y, -T / 2, 0.01);
      box(o.w, 0.05, 0.05, trim, o.x, y + o.h * 0.62, -T / 2, 0.01);
      if (i % 2 === 0) plant(o.x + o.w / 2 - 0.3, y, 0.02, 0.34);
    });
    into = group;
  };
  windowWall(walls.north, W, true);
  windowWall(walls.south, W);
  windowWall(walls.east, D, true);
  into = walls.west;
  box(T, WALL, D, wallPaint, -T / 2, 0, D / 2, 0).castShadow = false;
  add(boxGeometry(T, WALL, D, 0), SHADE_ONLY, -T / 2, WALL / 2, D / 2, group);
  box(T + 0.08, 0.09, D + 0.04, trim, -T / 2, WALL, D / 2, 0.03);
  box(0.05, 0.16, D, trim, 0.025, 0, D / 2, 0.01);
  into = group;

  function plant(x, y, z, size = 1, kind = 0) {
    const pot = tube(0.2 * size, 0.15 * size, 0.3 * size, kind ? 'clay:#c4694a' : 'glaze:#f1ebe0', x, y, z);
    pot.receiveShadow = true;
    const greens = ['leaf:#3f7f52', 'leaf:#539a63', 'leaf:#346c49'];
    if (size > 0.6) tube(0.185 * size, 0.185 * size, 0.02, 'foliage:#4a3527', x, y + 0.27 * size, z);
    const n = size > 0.6 ? 19 : 9;
    for (let i = 0; i < n; i += 1) {
      const a = i * 2.4;
      const up = i / n; // the last are the youngest, and stand straightest
      const long = size * (0.82 - up * 0.2);
      const m = add(
        leafShape(),
        paint(greens[i % 3]),
        x + Math.cos(a) * size * 0.05,
        y + size * 0.28,
        z + Math.sin(a) * size * 0.05,
      );
      m.scale.set(long * (0.8 + (i % 3) * 0.1), long * (0.75 + up * 0.75), long * (1.25 - up * 0.95));
      m.rotation.y = Math.PI / 2 - a;
    }
  }

  const castor = new THREE.SphereGeometry(0.036, 10, 8);
  const shadeCloth = new THREE.MeshStandardMaterial({
    color: '#f3dcae',
    roughness: 0.9,
    emissive: '#ffb45e',
    emissiveIntensity: 0,
    side: THREE.DoubleSide,
  });
  own.push(castor, shadeCloth);

  // ── A project's corner ────────────────────────────────────────────────────
  for (const pod of plan.pods) {
    const tone = new THREE.Color(pod.color);
    const weave = `#${tone.clone().lerp(new THREE.Color('#efe5d6'), 0.58).getHexString()}`;
    const border = `#${tone.clone().lerp(new THREE.Color('#efe5d6'), 0.25).getHexString()}`;
    const cx = pod.x + pod.w / 2;
    const cz = pod.z + pod.d / 2;
    box(pod.w, 0.03, pod.d, `carpet:${border}`, cx, 0, cz, 0.015).castShadow = false;
    box(pod.w - 0.16, 0.036, pod.d - 0.16, `carpet:${weave}`, cx, 0, cz, 0.015).castShadow = false;
    const ink = tone.clone().lerp(new THREE.Color('#1d1712'), 0.62);
    const { texture, ratio } = lettering(pod.name, `#${ink.getHexString()}`);
    const h = 0.56;
    const w = Math.min(pod.w - 0.5, h * ratio);
    const sign = new THREE.PlaneGeometry(w, w / ratio);
    const signInk = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
    own.push(texture, sign, signInk);
    const words = new THREE.Mesh(sign, signInk);
    words.rotation.x = -Math.PI / 2;
    words.position.set(pod.x + 0.28 + w / 2, 0.042, pod.z + pod.d - 0.34);
    group.add(words);

    const list = [];
    for (let i = 0; i < pod.desks; i += 1) {
      const x = pod.x + 0.25 + 2.1 * ((i % pod.cols) + 0.5);
      const z = pod.z + 1.4 + 2.55 * Math.floor(i / pod.cols);
      const top = 0.62;
      box(1.62, 0.055, 0.78, 'wood:#cfa274', x, top, z, 0.03);
      for (const [lx, lz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        box(0.045, top, 0.045, 'metal:#3a3a40', x + lx * 0.74, 0, z + lz * 0.33, 0.008);
      box(1.4, 0.26, 0.025, `weave:${border}`, x, top - 0.3, z + 0.33, 0.01);
      // A swivel chair in the project's cloth.
      const cz2 = z - 0.76;
      const cloth = `weave:${border}`;
      box(0.62, 0.1, 0.56, cloth, x, 0.37, cz2, 0.05);
      const rest = box(0.56, 0.52, 0.08, cloth, x, 0.6, cz2 - 0.33, 0.04);
      rest.rotation.x = -0.1;
      box(0.06, 0.34, 0.03, 'plastic:#2b2c33', x, 0.36, cz2 - 0.35, 0.01);
      tube(0.035, 0.035, 0.28, 'chrome:#c9ccd4', x, 0.1, cz2);
      for (let k = 0; k < 5; k += 1) {
        const a = (k / 5) * Math.PI * 2 + i;
        const foot = box(
          0.3,
          0.035,
          0.05,
          'plastic:#2b2c33',
          x + Math.cos(a) * 0.15,
          0.085,
          cz2 + Math.sin(a) * 0.15,
          0.012,
        );
        foot.rotation.y = -a;
        add(castor, paint('plastic:#1f2025'), x + Math.cos(a) * 0.29, 0.075, cz2 + Math.sin(a) * 0.29);
      }

      // The lid leans away from whoever sits there; shut when nobody does.
      const laptop = new THREE.Group();
      laptop.position.set(x, top + 0.07, z - 0.1);
      group.add(laptop);
      box(0.58, 0.025, 0.4, 'metal:#a4a7b1', 0, 0, 0, 0.012, laptop);
      const lid = new THREE.Group();
      lid.position.set(0, 0.025, 0.2);
      lid.userData.moves = true;
      laptop.add(lid);
      box(0.58, 0.4, 0.016, 'metal:#a9acb6', 0, 0, 0, 0.008, lid);
      box(0.5, 0.004, 0.17, 'plastic:#24252b', 0, 0.024, 0.075, 0, laptop);
      box(0.17, 0.003, 0.1, 'metal:#aeb1ba', 0, 0.024, -0.11, 0, laptop);
      screenTexture ??= screen();
      const face = new THREE.PlaneGeometry(0.54, 0.36);
      const lit = new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false });
      own.push(face, lit);
      const picture = new THREE.Mesh(face, lit);
      picture.position.set(0, 0.2, -0.0095);
      picture.rotation.y = Math.PI;
      lid.add(picture);
      const badge = new THREE.MeshBasicMaterial({ color: tone, toneMapped: false });
      const dot = new THREE.CircleGeometry(0.05, 20);
      own.push(badge, dot);
      const mark = new THREE.Mesh(dot, badge);
      mark.position.set(0, 0.2, 0.0125);
      lid.add(mark);
      const screenGlow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: GLOW,
          color: '#bcd9ff',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      screenGlow.scale.setScalar(1.25);
      screenGlow.position.set(x, top + 0.36, z - 0.22);
      own.push(screenGlow.material);
      group.add(screenGlow);

      if (i % 2 === 0) {
        tube(0.1, 0.11, 0.03, 'metal:#3b3b42', x + 0.62, top + 0.07, z + 0.05);
        const arm = tube(0.014, 0.014, 0.4, 'metal:#3b3b42', x + 0.62, top + 0.09, z + 0.05);
        arm.rotation.z = 0.16;
        tube(0.05, 0.12, 0.13, 'metal:#d9a052', x + 0.56, top + 0.42, z + 0.03);
        glow('#ffc36b', 1.35, x + 0.54, top + 0.4, z + 0.06, 0.5);
        glow('#ffb655', 1.5, x + 0.42, top + 0.078, z, 0.4, true);
      } else {
        tube(
          0.055,
          0.048,
          0.12,
          ['glaze:#d5644c', 'glaze:#4f80cf', 'glaze:#d9a53c'][i % 3],
          x + 0.55,
          top + 0.07,
          z + 0.08,
        );
        tube(0.047, 0.047, 0.004, 'glaze:#3a2417', x + 0.55, top + 0.188, z + 0.08);
        box(0.3, 0.035, 0.22, 'weave:#5f78bb', x - 0.56, top + 0.07, z + 0.06, 0.01).rotation.y = 0.2;
        box(0.27, 0.03, 0.2, 'weave:#d98f4b', x - 0.55, top + 0.105, z + 0.06, 0.01).rotation.y = -0.1;
      }
      block(x - 0.8, z - 0.4, x + 0.8, z + 0.4, 0.05);
      list.push({
        x,
        y: 0,
        z: z - 0.72,
        seat: 0.46,
        yaw: 0,
        stand: { x: x - 0.1, y: 0, z: z + 0.82, facing: true },
        lid,
        screenGlow,
      });
    }
    seats.set(pod.id, list);
  }
  // Every lamp here is worked out for every speck of the picture, so a large
  // room has a few that reach far rather than one to a project.
  const lit =
    plan.pods.length <= 6
      ? plan.pods.map((p) => [p.x + p.w / 2, p.z + p.d / 2, Math.max(p.w, p.d) * 1.5, 9])
      : [0, 1, 2].flatMap((i) =>
          [0, 1].map((j) => [
            ((i + 0.5) / 3) * W,
            ((j + 0.5) / 2) * D * 0.86,
            Math.max(W / 3, D / 2) * 1.5,
            1.05 * Math.max(W / 3, D / 2) ** 1.25,
          ]),
        );
  for (const [x, z, reach, power] of lit) {
    const lamp = new THREE.PointLight('#ffb866', 0, reach, 1.6);
    lamp.position.set(x, 2.1, z);
    group.add(lamp);
    lampLights.push({ light: lamp, power });
  }

  // ── Along the left wall: door, coffee, books ──────────────────────────────
  const doorZ = 1.35;
  into = walls.west;
  box(0.06, 2.2, 1.12, trim, 0.03, 0, doorZ, 0.02);
  box(0.07, 2.08, 0.94, 'wood:#5d8a80', 0.05, 0.02, doorZ, 0.02);
  add(new THREE.SphereGeometry(0.045, 12, 10), paint('chrome:#e3b75c'), 0.13, 1.02, doorZ + 0.34);

  const barZ = 3.75;
  into = group;
  box(0.72, 0.86, 2.2, 'wood:#66789a', 0.42, 0, barZ, 0.04);
  box(0.8, 0.07, 2.3, 'glaze:#efeae0', 0.42, 0.86, barZ, 0.03);
  box(0.42, 0.52, 0.46, 'plastic:#2b2c33', 0.36, 0.93, barZ - 0.55, 0.06);
  box(0.12, 0.08, 0.3, 'chrome:#d6d9e0', 0.6, 1.22, barZ - 0.55, 0.02);
  for (let i = 0; i < 3; i += 1)
    tube(
      0.06,
      0.05,
      0.12,
      ['glaze:#d5644c', 'glaze:#f1ebe0', 'glaze:#5d9a72'][i],
      0.55,
      0.93,
      barZ + 0.05 + i * 0.22,
    );
  plant(0.4, 0.93, barZ + 0.88, 0.4);
  into = walls.west;
  box(0.26, 0.05, 1.7, 'wood:#b98a5c', 0.15, 1.92, barZ, 0.015);
  for (let i = 0; i < 6; i += 1)
    tube(
      0.06,
      0.055,
      0.15,
      ['glaze:#f1ebe0', 'glaze:#d98f4b', 'glaze:#5f78bb'][i % 3],
      0.16,
      1.97,
      barZ - 0.62 + i * 0.25,
    );
  block(0, barZ - 1.15, 0.8, barZ + 1.15);

  const clockZ = (doorZ + barZ) / 2 + 0.1;
  const clock = new THREE.Group();
  clock.userData.moves = true;
  clock.position.set(0.03, 2.35, clockZ);
  clock.rotation.y = Math.PI / 2;
  into.add(clock);
  const disc = (r, color, z) => {
    const g = new THREE.CircleGeometry(r, 40);
    own.push(g);
    const m = new THREE.Mesh(g, paint(color));
    m.position.z = z;
    clock.add(m);
  };
  disc(0.34, '#2f3038', 0.01);
  disc(0.3, '#fdfbf6', 0.02);
  const hand = (length, width) => {
    const pivot = new THREE.Group();
    pivot.position.z = 0.03;
    const m = box(width, length, 0.01, '#2f3038', 0, 0, 0, 0, pivot);
    m.castShadow = false;
    clock.add(pivot);
    return pivot;
  };
  const hours = hand(0.16, 0.035);
  const minutes = hand(0.24, 0.022);

  const shelfZ = D - 1.9;
  box(0.4, 2.1, 1.5, 'wood:#b98a5c', 0.22, 0, shelfZ, 0.03);
  const books = ['#c25f43', '#5871b3', '#d29f36', '#558f69', '#97598f', '#e6dfd2', '#424d64'].map(
    (c) => `weave:${c}`,
  );
  let b = 0;
  for (let s = 0; s < 4; s += 1) {
    box(0.03, 0.4, 1.36, 'wood:#7d5a3b', 0.42, 0.1 + s * 0.49, shelfZ, 0.005);
    for (let z = shelfZ - 0.6; z < shelfZ + 0.52; b += 1) {
      const w = 0.07 + ((b * 37) % 5) * 0.012;
      if ((b * 53) % 11 !== 3)
        box(0.1, 0.24 + ((b * 29) % 6) * 0.022, w, books[b % 7], 0.44, 0.1 + s * 0.49, z + w / 2, 0.008);
      z += w + 0.008;
    }
  }
  block(0, shelfZ - 0.75, 0.5, shelfZ + 0.75);

  // What hangs between them.
  const from = barZ + 1.6;
  const to = shelfZ - 1.1;
  if (to - from > 1.9) {
    const z = from + 0.95;
    box(0.05, 1.15, 1.8, 'metal:#c9ccd4', 0.03, 1.1, z, 0.02);
    box(0.05, 1.05, 1.7, 'glaze:#fbfbfa', 0.045, 1.15, z, 0.01);
    const notes = ['#ffd27a', '#ff9f8f', '#8fd3ff', '#a6e6b0'];
    for (let i = 0; i < 7; i += 1)
      box(
        0.02,
        0.17,
        0.17,
        notes[(i * 3) % 4],
        0.075,
        1.32 + (i % 3) * 0.26,
        z - 0.62 + Math.floor(i / 3) * 0.24,
        0.005,
      );
    for (const [y, w] of [
      [1.95, 0.55],
      [1.8, 0.4],
      [1.65, 0.5],
    ])
      box(0.012, 0.03, w, '#5b6b86', 0.074, y, z + 0.4 - (0.55 - w) / 2, 0);
  }
  for (let z = from + 2.6, i = 0; z < to; z += 1.05, i += 1) {
    const [mount, art] = [
      ['#f0d9b8', '#d9785a'],
      ['#dbe6ee', '#4f79a8'],
      ['#e5ecd9', '#5fa571'],
    ][i % 3];
    box(0.05, 0.98, 0.74, 'wood:#5b4030', 0.03, 1.28, z, 0.015);
    box(0.05, 0.9, 0.66, mount, 0.04, 1.32, z, 0.005);
    const round = new THREE.CircleGeometry(0.19, 32);
    own.push(round);
    const m = new THREE.Mesh(round, paint(art));
    m.rotation.y = Math.PI / 2;
    m.position.set(0.068, 1.86 - (i % 2) * 0.16, z);
    into.add(m);
    box(0.012, 0.15, 0.66, art, 0.062, 1.33 + (i % 3) * 0.05, z, 0);
  }

  into = group;

  // ── The lounge, where whoever has nothing to do goes ──────────────────────
  const lx = plan.lounge.x + 0.75;
  const lz = plan.lounge.z + 1.5;
  const couch = 'weave:#c9775a';
  const cushion = 'weave:#d68a6d';
  const lounge = [];
  const rug = new THREE.CircleGeometry(2.15, 60);
  own.push(rug);
  for (const [scale, color, y] of [
    [1, 'carpet:#b9c4ba', 0.012],
    [0.9, 'carpet:#dfe4d9', 0.018],
  ]) {
    const m = new THREE.Mesh(rug, paint(color));
    m.rotation.x = -Math.PI / 2;
    m.scale.set(scale * 1.15, scale * 0.9, 1);
    m.position.set(lx + 2.6, y, lz + 2);
    m.receiveShadow = true;
    group.add(m);
  }
  // Two sofas in an L, both open to whoever is looking.
  box(4.4, 0.4, 1, couch, lx + 2.8, 0.08, lz, 0.12);
  box(4.4, 0.95, 0.3, couch, lx + 2.8, 0.08, lz - 0.55, 0.14);
  for (const s of [-1, 1]) box(0.28, 0.68, 1.05, couch, lx + 2.8 + s * 2.16, 0.08, lz, 0.13);
  for (let i = 0; i < 3; i += 1) {
    const x = lx + 1.47 + i * 1.33;
    box(1.29, 0.14, 0.82, cushion, x, 0.44, lz + 0.08, 0.06);
    lounge.push({ x, y: 0, z: lz + 0.02, seat: 0.62, yaw: 0.12 });
  }
  block(lx + 0.5, lz - 0.62, lx + 5, lz + 0.42, 0);
  box(1, 0.4, 3, couch, lx - 0.1, 0.08, lz + 2.45, 0.12);
  box(0.3, 0.95, 3, couch, lx - 0.6, 0.08, lz + 2.45, 0.14);
  for (const s of [-1, 1]) box(1.05, 0.68, 0.26, couch, lx - 0.1, 0.08, lz + 2.45 + s * 1.44, 0.13);
  for (let i = 0; i < 2; i += 1) {
    const z = lz + 1.8 + i * 1.32;
    box(0.82, 0.14, 1.28, cushion, lx - 0.02, 0.44, z, 0.06);
    lounge.push({ x: lx - 0.04, y: 0, z, seat: 0.62, yaw: Math.PI / 2 - 0.12 });
  }
  block(lx - 0.75, lz + 0.9, lx + 0.4, lz + 4, 0);
  tube(0.55, 0.55, 0.05, 'wood:#b98a5c', lx + 2.4, 0.36, lz + 1.75);
  tube(0.05, 0.3, 0.36, 'metal:#3b3b42', lx + 2.4, 0, lz + 1.75);
  tube(0.06, 0.05, 0.12, 'glaze:#5f78bb', lx + 2.6, 0.41, lz + 1.6);
  tube(0.051, 0.051, 0.004, 'glaze:#3a2417', lx + 2.6, 0.528, lz + 1.6);
  box(0.34, 0.03, 0.24, 'weave:#d9a53c', lx + 2.2, 0.42, lz + 1.85, 0.01).rotation.y = 0.4;
  block(lx + 1.9, lz + 1.25, lx + 2.9, lz + 2.25, 0);
  const bag = new THREE.LatheGeometry(
    new THREE.SplineCurve(
      [
        [0, 0],
        [0.62, 0.02],
        [0.8, 0.2],
        [0.72, 0.42],
        [0.5, 0.56],
        [0.22, 0.6],
        [0, 0.6],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    ).getPoints(26),
    36,
  );
  own.push(bag);
  for (const [x, z, color] of [
    [4.75, 1.55, 'weave:#6c8cc9'],
    [4.55, 3.1, 'weave:#d9a84a'],
    [2.95, 3.55, 'weave:#74a884'],
  ]) {
    add(bag, paint(color), lx + x, 0, lz + z);
    lounge.push({ x: lx + x, y: 0, z: lz + z, seat: 0.6, yaw: Math.PI / 4 });
    block(lx + x - 0.5, lz + z - 0.5, lx + x + 0.5, lz + z + 0.5, 0);
  }
  tube(0.2, 0.22, 0.04, 'metal:#3b3b42', lx - 0.35, 0, lz - 0.1);
  tube(0.02, 0.02, 1.75, 'metal:#3b3b42', lx - 0.35, 0, lz - 0.1);
  tube(0.16, 0.3, 0.32, shadeCloth, lx - 0.35, 1.68, lz - 0.1);
  glow('#ffc36b', 2.6, lx - 0.33, 1.72, lz - 0.05, 0.62);
  const loungeLamp = new THREE.PointLight('#ffb866', 0, 8, 1.5);
  loungeLamp.position.set(lx + 1.2, 1.8, lz + 1);
  group.add(loungeLamp);
  lampLights.push({ light: loungeLamp, power: 11 });
  block(lx - 0.5, lz - 0.3, lx - 0.1, lz + 0.1, 0);

  // ── The front corner, where whoever needs you comes to ────────────────────
  const fx = plan.front.x + plan.front.w / 2;
  const fz = plan.front.z + plan.front.d / 2;
  const mat = new THREE.CircleGeometry(1.85, 60);
  own.push(mat);
  const mats = new THREE.Group();
  mats.userData.moves = true;
  mats.position.set(fx, 0, fz);
  group.add(mats);
  for (const [scale, color, y] of [
    [1, 'carpet:#d8902e', 0.014],
    [0.93, 'carpet:#eccb8d', 0.02],
  ]) {
    const m = new THREE.Mesh(mat, paint(color));
    m.rotation.x = -Math.PI / 2;
    m.scale.setScalar(scale);
    m.position.y = y;
    m.receiveShadow = true;
    mats.add(m);
  }
  // Side by side as the viewer sees them, then rows between those. The more
  // there are, the closer they stand and the wider the mat.
  const front = [];
  const setFront = (n) => {
    const step = n > 6 ? 1.12 : 1.55;
    const rows = n > 6 ? [4, 5, 4, 5, 4] : [3, 2, 1];
    const places = rows.flatMap((count, row) =>
      Array.from({ length: count }, (_, i) => [
        (i % 2 ? 1 : -1) * (count % 2 ? Math.ceil(i / 2) : Math.floor(i / 2) + 0.5) * step,
        (n > 6 ? 1.7 : 0.3) - row * (n > 6 ? 1 : 1.12),
      ]),
    );
    front.splice(
      0,
      front.length,
      ...places.map(([side, near]) => ({
        x: fx + (side + near) * Math.SQRT1_2,
        y: 0,
        z: fz + (near - side) * Math.SQRT1_2,
        facing: true,
      })),
    );
    mats.scale.set(n > 6 ? 1.5 : 1, 1, n > 6 ? 1.5 : 1);
  };
  setFront(0);

  plant(W - 0.55, 0, 0.55, 1.5, 1);
  plant(0.6, 0, D - 0.62, 1.2, 1);
  block(W - 0.9, 0.2, W, 0.9);
  block(0, D - 1, 0.9, D);

  // ── Dressed for the day ───────────────────────────────────────────────────
  if (dress.lights) {
    const bulb = new THREE.SphereGeometry(0.065, 10, 8);
    own.push(bulb);
    const tones = ['#ffd27a', '#ff8f8f', '#8fd3ff', '#a6f0b0', '#ffb3ec'];
    const string = (parent, length, at) => {
      into = parent;
      const spans = Math.round(length / 2.4);
      const points = [];
      for (let i = 0; i <= spans * 10; i += 1) {
        const t = (i % 10) / 10;
        points.push(at((i / (spans * 10)) * length, WALL - 0.14 - 0.3 * 4 * t * (1 - t)));
      }
      const wire = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 2, 0.012, 5);
      own.push(wire);
      add(wire, paint('#3c4a41'), 0, 0, 0).castShadow = false;
      points.forEach((p, i) => {
        if (i % 5) return;
        const color = tones[(i / 5) % 5];
        const m = new THREE.MeshBasicMaterial({ color, toneMapped: false });
        own.push(m);
        const mesh = new THREE.Mesh(bulb, m);
        mesh.position.copy(p).y -= 0.05;
        into.add(mesh);
        glow(color, 0.62, p.x, p.y - 0.05, p.z, 0.42);
      });
      into = group;
    };
    string(walls.north, W - 0.3, (d, y) => new THREE.Vector3(0.15 + d, y, 0.09));
    string(walls.south, W - 0.3, (d, y) => new THREE.Vector3(0.15 + d, y, 0.09));
    string(walls.east, D - 0.3, (d, y) => new THREE.Vector3(0.15 + d, y, 0.09));
    string(walls.west, D - 0.3, (d, y) => new THREE.Vector3(0.09, y, 0.15 + d));
  }

  // ── Finding a way across it ───────────────────────────────────────────────
  const cellOf = (p) => [
    Math.min(cols - 1, Math.max(0, Math.floor(p.x / CELL))),
    Math.min(rows - 1, Math.max(0, Math.floor(p.z / CELL))),
  ];
  const path = (from, to) => {
    const [sx, sz] = cellOf(from);
    const [tx, tz] = cellOf(to);
    const goal = tz * cols + tx;
    const start = sz * cols + sx;
    const cost = new Map([[start, 0]]);
    const via = new Map();
    const open = [[0, start]];
    // Furniture costs dearly rather than being closed off: a seat is among
    // it, and nobody should ever be stuck.
    while (open.length) {
      let at = 0;
      for (let i = 1; i < open.length; i += 1) if (open[i][0] < open[at][0]) at = i;
      const [, n] = open.splice(at, 1)[0];
      if (n === goal) break;
      const cx = n % cols;
      const cz = (n - cx) / cols;
      for (let dz = -1; dz <= 1; dz += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dz) continue;
          const x = cx + dx;
          const z = cz + dz;
          if (x < 0 || z < 0 || x >= cols || z >= rows) continue;
          const k = z * cols + x;
          const c = cost.get(n) + Math.hypot(dx, dz) * (blocked[k] ? 14 : 1);
          if (c >= (cost.get(k) ?? Infinity)) continue;
          cost.set(k, c);
          via.set(k, n);
          open.push([c + Math.hypot(tx - x, tz - z), k]);
        }
    }
    const steps = [];
    for (let n = goal; n !== undefined && n !== start; n = via.get(n))
      steps.push({ x: ((n % cols) + 0.5) * CELL, z: (Math.floor(n / cols) + 0.5) * CELL });
    steps.reverse();
    // Every third step is enough to turn by, and looks less like a grid.
    const smooth = steps.filter((_, i) => i % 3 === 2);
    smooth.push({ x: to.x, z: to.z });
    return smooth;
  };

  // What never moves is drawn in one go per material, not piece by piece.
  group.updateMatrixWorld(true);
  for (const root of [group, ...Object.values(walls)]) {
    const still = new Map();
    const back = root.matrixWorld.clone().invert();
    root.traverse((o) => {
      if (!o.isMesh || !o.material.userData.stuff) return;
      for (let up = o; up && up !== root; up = up.parent) if (up.userData.moves) return;
      const key = `${o.material.uuid}|${o.castShadow}`;
      still.set(key, [...(still.get(key) ?? []), o]);
    });
    for (const list of still.values()) {
      if (list.length < 2) continue;
      const parts = list.map((o) => {
        const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone())
          .applyMatrix4(o.matrixWorld)
          .applyMatrix4(back);
        for (const name of Object.keys(g.attributes))
          if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
        return g;
      });
      const merged = mergeGeometries(parts);
      for (const g of parts) g.dispose();
      own.push(merged);
      const mesh = new THREE.Mesh(merged, list[0].material);
      mesh.castShadow = list[0].castShadow;
      mesh.receiveShadow = true;
      root.add(mesh);
      for (const o of list) o.removeFromParent();
    }
  }

  // The walls between the viewer and the room sink into the floor.
  const showWalls = (x, z, dt) => {
    let moved = false;
    for (const wall of Object.values(walls)) {
      const [ix, iz] = wall.userData.inward;
      const to = x * ix + z * iz > -0.05 ? 1 : 0;
      wall.userData.up ??= to;
      const up = wall.userData.up;
      const next = dt === undefined ? to : up + (to - up) * (1 - Math.exp(-dt * 12));
      wall.userData.up = Math.abs(to - next) < 0.004 ? to : next;
      if (wall.userData.up !== up) moved = true;
      wall.scale.y = Math.max(0.001, wall.userData.up);
      wall.visible = wall.userData.up > 0;
    }
    return moved;
  };

  return {
    group,
    W,
    D,
    height: WALL,
    seats,
    lounge,
    front,
    coffee: { x: 1.15, y: 0, z: barZ - 0.35, yaw: 0.5 },
    door: { x: 0.6, y: 0, z: doorZ },
    path,
    pods: plan.pods,
    setFront,
    showWalls,
    setClock: (now) => {
      const m = now.getMinutes();
      minutes.rotation.z = (-m / 60) * Math.PI * 2;
      hours.rotation.z = (-((now.getHours() % 12) + m / 60) / 12) * Math.PI * 2;
    },
    setLamps: (level) => {
      for (const g of glows) g.material.opacity = g.strength * (0.08 + 0.92 * level);
      for (const l of lampLights) l.light.intensity = l.power * level;
      shadeCloth.emissiveIntensity = level * 1.1;
    },
    dispose: () => {
      group.removeFromParent();
      for (const item of own) item.dispose();
    },
  };
};
