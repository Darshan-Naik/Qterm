// What is around the room, so that it fills the window from any angle.
import * as THREE from '../vendor/three.js';
import { mergeVertices } from '../vendor/three.js';
import { stuff } from './materials.js';

const rand = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const lawn = () => {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6f9659';
  ctx.fillRect(0, 0, 512, 512);
  const r = rand(5);
  for (let i = 0; i < 2600; i += 1) {
    ctx.fillStyle = `hsla(${98 + r() * 26} ${24 + r() * 14}% ${36 + r() * 14}% / .45)`;
    ctx.fillRect(r() * 512, r() * 512, 2 + r() * 3, 2 + r() * 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(26, 26);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

// A crown is lumpy: a ball pushed in and out.
const crownShape = () => {
  const ball = new THREE.IcosahedronGeometry(0.85, 6);
  for (const name of ['uv', 'normal']) ball.deleteAttribute(name);
  const g = mergeVertices(ball);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const lump =
      Math.sin(n.x * 6 + 1) * Math.sin(n.y * 7) * Math.sin(n.z * 6 + 2) * 0.16 +
      Math.sin(n.x * 15) * Math.sin(n.y * 14 + 1) * Math.sin(n.z * 16) * 0.06;
    v.multiplyScalar(1 + lump);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
};

// A tuft of grass.
const tuftShape = () => {
  const at = [];
  for (let i = 0; i < 7; i += 1) {
    const a = i * 2.4;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const h = 0.11 + (i % 3) * 0.045;
    const out = 0.05 + (i % 4) * 0.014;
    at.push(
      c * 0.02 - s * 0.012,
      0,
      s * 0.02 + c * 0.012,
      c * 0.02 + s * 0.012,
      0,
      s * 0.02 - c * 0.012,
      c * (0.02 + out),
      h,
      s * (0.02 + out),
    );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  // Lit as the lawn is, not as slivers standing on it.
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      at.map((_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  return g;
};

export class Outdoors {
  constructor(scene) {
    this.scene = scene;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2;
    this.canvas.height = 256;
    this.back = new THREE.CanvasTexture(this.canvas);
    this.back.colorSpace = THREE.SRGBColorSpace;
    scene.background = this.back;
    scene.fog = new THREE.Fog('#ffffff', 60, 190);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(210, 48),
      new THREE.MeshStandardMaterial({ map: lawn(), roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.36;
    ground.receiveShadow = true;
    scene.add(ground);
  }

  light(l) {
    const ctx = this.canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, `#${l.top.getHexString()}`);
    g.addColorStop(0.5, `#${l.low.getHexString()}`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2, 256);
    this.back.needsUpdate = true;
    this.scene.fog.color.copy(l.low);
  }

  // Trees and a path, laid around a room of this size.
  around(W, D, doorZ) {
    this.group?.removeFromParent();
    for (const g of this.own ?? []) g.dispose();
    this.own = [];
    const group = (this.group = new THREE.Group());
    const r = rand(41);
    const spots = [];
    for (let tries = 0; tries < 900 && spots.length < 90; tries += 1) {
      const a = r() * Math.PI * 2;
      const far = 5 + r() ** 0.8 * 46;
      const x = W / 2 + Math.cos(a) * (W / 2 + far);
      const z = D / 2 + Math.sin(a) * (D / 2 + far);
      const out = Math.max(-x, x - W, -z, z - D);
      if (out < 5.5 || (x < 0 && Math.abs(z - doorZ) < 2.4)) continue;
      const size = 0.8 + r() * 0.6;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 2.6)) continue;
      spots.push({ x, z, size, tone: r(), turn: r() * 6 });
    }
    const trunk = new THREE.CylinderGeometry(0.1, 0.15, 1, 8).translate(0, 0.5, 0);
    const crown = crownShape();
    const bark = stuff('wood', '#7d5f45');
    const leaf = stuff('foliage', '#ffffff');
    const slab = new THREE.CylinderGeometry(0.46, 0.46, 0.05, 20);
    const stone = stuff('clay', '#cfc7b8');
    this.own.push(trunk, crown, slab);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const many = (geometry, material, list) => {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach(([x, y, z, sx, sy, sz, color, turn = 0], i) => {
        mesh.setMatrixAt(
          i,
          m.compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(sx, sy, sz)),
        );
        if (color) mesh.setColorAt(i, color.isColor ? color : new THREE.Color(color));
      });
      mesh.frustumCulled = false;
      group.add(mesh);
      this.own.push(mesh);
    };
    const greens = ['#6fa36a', '#5f9661', '#84b272', '#4f8a5f', '#97b567'];
    many(
      trunk,
      bark,
      spots.map((s) => [s.x, -0.36, s.z, s.size, s.size, s.size]),
    );
    many(
      crown,
      leaf,
      spots.flatMap((s) => {
        const c = greens[(s.tone * 5) | 0];
        return [
          [s.x, -0.36 + 1.55 * s.size, s.z, s.size, s.size * 0.95, s.size, c, s.turn],
          [
            s.x + 0.2 * s.size,
            -0.36 + 2.25 * s.size,
            s.z - 0.12 * s.size,
            s.size * 0.68,
            s.size * 0.7,
            s.size * 0.68,
            c,
            s.turn,
          ],
        ];
      }),
    );
    many(
      slab,
      stone,
      Array.from({ length: 26 }, (_, i) => [
        -1 - i * 1.15,
        -0.35,
        doorZ + Math.sin(i * 0.42) * Math.min(1.4, i * 0.12),
        1,
        1,
        0.8,
        null,
        i,
      ]),
    );
    const tuft = tuftShape();
    const blade = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.95,
      side: THREE.DoubleSide,
    });
    this.own.push(tuft, blade);
    const meadow = [];
    while (meadow.length < 7000) {
      const x = -13 + r() * (W + 26);
      const z = -13 + r() * (D + 26);
      if (x > -0.4 && x < W + 0.4 && z > -0.4 && z < D + 0.4) continue;
      if (x < 0 && Math.abs(z - doorZ) < 0.9) continue;
      const s = 0.7 + r() * 0.9;
      meadow.push([
        x,
        -0.365,
        z,
        s,
        s,
        s,
        new THREE.Color().setHSL((88 + r() * 24) / 360, 0.26 + r() * 0.14, 0.3 + r() * 0.12),
        r() * 6,
      ]);
    }
    many(tuft, blade, meadow);
    // Soft pools of shade under them stand in for real shadows.
    const shade = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2);
    const dark = new THREE.MeshBasicMaterial({
      color: '#1f3a2a',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    });
    this.own.push(shade, dark);
    many(
      shade,
      dark,
      spots.map((s) => [s.x + 0.25, -0.345, s.z + 0.45, s.size * 0.95, 1, s.size * 0.85]),
    );
    this.scene.add(group);
  }
}
