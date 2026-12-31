// What is outside the windows: the real hour, and what the day is.
import * as THREE from '../vendor/three.js';

const W = 1024;
const H = 300;
const FINE = 2;

const STOPS = [
  // hour, top, horizon, light colour, light strength, fill strength, lamps
  [0, '#070b1f', '#1b2145', '#8fa6ff', 0.35, 0.62, 1],
  [5, '#101a3f', '#473a6b', '#9aa8ff', 0.4, 0.7, 1],
  [6.5, '#5b7fc4', '#ffb98a', '#ffc79a', 1.7, 1.25, 0.35],
  [9, '#5fa8ee', '#cfeaff', '#fff1dc', 2.9, 1.7, 0],
  [15.5, '#59a2ec', '#d8edff', '#ffeed2', 2.9, 1.7, 0],
  [17.5, '#5a74bd', '#ffb27a', '#ffb880', 2.1, 1.25, 0.4],
  [18.6, '#2c2f69', '#e07a72', '#d99bb0', 0.8, 0.85, 0.9],
  [20, '#0b1030', '#27305e', '#8fa6ff', 0.4, 0.66, 1],
  [24, '#070b1f', '#1b2145', '#8fa6ff', 0.35, 0.62, 1],
];

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export const lightAt = (hour) => {
  let i = 0;
  while (i < STOPS.length - 2 && hour >= STOPS[i + 1][0]) i += 1;
  const [a, b] = [STOPS[i], STOPS[i + 1]];
  const t = Math.min(1, Math.max(0, (hour - a[0]) / (b[0] - a[0])));
  const num = (k) => a[k] + (b[k] - a[k]) * t;
  return {
    top: mix(a[1], b[1], t),
    low: mix(a[2], b[2], t),
    sun: mix(a[3], b[3], t),
    sunPower: num(4),
    fill: num(5),
    lamps: num(6),
  };
};

// Where the light comes from, as a direction: over the window wall, from the
// right in the morning to the left by evening. At night the moon takes the same
// way back, so that nothing jumps when one gives way to the other.
const RISE = 6;
const SET = 18.5;
export const sunAt = (hour) => {
  const day = hour >= RISE && hour < SET;
  const way = day ? (hour - RISE) / (SET - RISE) : ((hour - SET + 24) % 24) / (24 - SET + RISE);
  const side = Math.cos(way * Math.PI) * (day ? 1 : -1) * 1.1;
  const height = 0.46 + Math.sin(way * Math.PI) * (day ? 0.54 : 0.34);
  return new THREE.Vector3(
    Math.sin(side) * Math.cos(height),
    Math.sin(height),
    -Math.cos(side) * Math.cos(height),
  );
};

const rand = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

export class Sky {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W * FINE;
    this.canvas.height = H * FINE;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.bursts = [];
    this.nextBurst = 0.4;
    const r = rand(77);
    this.stars = Array.from({ length: 90 }, () => [r() * W, r() * H * 0.7, 0.5 + r() * 1.1, r()]);
    this.towers = [];
    for (let x = -10; x < W; ) {
      const w = 26 + r() * 52;
      this.towers.push({ x, w, h: 30 + r() * 85, windows: Array.from({ length: 60 }, r) });
      x += w + r() * 10;
    }
  }

  draw(hour, dt = 0, fireworks = false) {
    const { ctx } = this;
    ctx.setTransform(FINE, 0, 0, FINE, 0, 0);
    const light = lightAt(hour);
    const night = light.lamps;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, `#${light.top.getHexString()}`);
    g.addColorStop(1, `#${light.low.getHexString()}`);
    ctx.globalAlpha = 1;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    if (night > 0.5) {
      ctx.fillStyle = '#fff';
      for (const [x, y, s, a] of this.stars) {
        ctx.globalAlpha = (night - 0.5) * (0.6 + a);
        ctx.fillRect(x, y, s * 1.6, s * 1.6);
      }
      ctx.globalAlpha = Math.min(1, (night - 0.5) * 2);
      ctx.fillStyle = '#fdf3d8';
      ctx.beginPath();
      ctx.arc(W * 0.76, 66, 21, 0, 7);
      ctx.fill();
      ctx.fillStyle = `#${light.top.getHexString()}`;
      ctx.beginPath();
      ctx.arc(W * 0.76 + 10, 60, 18, 0, 7);
      ctx.fill();
    } else {
      ctx.fillStyle = '#fff';
      for (const [x, y, s] of [
        [150, 70, 1],
        [430, 46, 0.7],
        [700, 92, 1.15],
        [930, 58, 0.8],
      ]) {
        ctx.globalAlpha = 0.55 * (1 - night);
        ctx.beginPath();
        ctx.ellipse(x, y, 58 * s, 13 * s, 0, 0, 7);
        ctx.ellipse(x - 14 * s, y - 11 * s, 25 * s, 16 * s, 0, 0, 7);
        ctx.ellipse(x + 18 * s, y - 8 * s, 20 * s, 12 * s, 0, 0, 7);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (fireworks) this.fireworks(dt);
    const near = light.low.clone().lerp(light.top, 0.55).multiplyScalar(0.62);
    for (const t of this.towers) {
      ctx.fillStyle = `#${near.getHexString()}`;
      ctx.fillRect(t.x, H - t.h, t.w, t.h);
      const day = night < 0.25;
      ctx.fillStyle = day ? '#eaf6ff' : '#ffd58a';
      let n = 0;
      for (let y = H - t.h + 8; y < H - 6; y += 12)
        for (let x = t.x + 6; x < t.x + t.w - 7; x += 10) {
          const v = t.windows[n++ % 60];
          if (v < 0.42) continue;
          ctx.globalAlpha = day ? 0.1 + v * 0.16 : night * v * 0.85;
          ctx.fillRect(x, y, 4, 5);
        }
      ctx.globalAlpha = 1;
    }
    this.texture.needsUpdate = true;
    return light;
  }

  fireworks(dt) {
    const { ctx } = this;
    this.nextBurst -= dt;
    if (this.nextBurst <= 0) {
      this.nextBurst = 0.25 + Math.random() * 0.7;
      const hue = [45, 320, 200, 150, 15, 275][(Math.random() * 6) | 0];
      this.bursts.push({
        x: 60 + Math.random() * (W - 120),
        y: 50 + Math.random() * 100,
        r: 55 + Math.random() * 60,
        hue,
        age: 0,
        n: 26 + ((Math.random() * 14) | 0),
      });
    }
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const b of this.bursts) {
      b.age += dt;
      const t = b.age / 1.7;
      const out = 1 - (1 - Math.min(1, t)) ** 3;
      const fade = Math.max(0, 1 - t) ** 1.4;
      for (let i = 0; i < b.n; i += 1) {
        const a = (i / b.n) * Math.PI * 2;
        const reach = b.r * out * (0.72 + (0.28 * ((i * 7) % 5)) / 4);
        const drop = 26 * t * t;
        ctx.globalAlpha = fade;
        ctx.strokeStyle = `hsl(${b.hue + (i % 3) * 12} 100% ${64 + 24 * (1 - t)}%)`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(b.x + Math.cos(a) * reach * 0.78, b.y + Math.sin(a) * reach * 0.78 + drop * 0.7);
        ctx.lineTo(b.x + Math.cos(a) * reach, b.y + Math.sin(a) * reach + drop);
        ctx.stroke();
      }
    }
    this.bursts = this.bursts.filter((b) => b.age < 1.7);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}

// What the day is, for how the room is dressed.
export const occasion = (now) => {
  const m = now.getMonth();
  const d = now.getDate();
  const h = now.getHours();
  return {
    lights: (m === 11 && d >= 20) || (m === 0 && d <= 4),
    fireworks: (m === 11 && d === 31 && h >= 18) || (m === 0 && d === 1 && (h < 3 || h >= 18)),
  };
};
