// What things are made of. Every surface is painted here once, as a small
// tile of height, tone and roughness, and laid over any shape from three
// sides, so nothing needs unwrapping and still furniture can be merged.
import * as THREE from '../vendor/three.js';

const N = 512;
const rand = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Smooth noise that repeats at the tile's edge.
const noise = (seed, cells) => {
  const r = rand(seed);
  const g = Float32Array.from({ length: cells * cells }, r);
  const at = (x, y) => g[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)];
  return (u, v) => {
    const x = u * cells;
    const y = v * cells;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const f = (t) => t * t * (3 - 2 * t);
    const [a, b] = [f(x - i), f(y - j)];
    return (
      (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
    );
  };
};
const cloud = (seed, cells, octaves = 4) => {
  const layers = Array.from({ length: octaves }, (_, i) => noise(seed + i * 7, cells * 2 ** i));
  return (u, v) => layers.reduce((s, n, i) => s + n(u, v) / 2 ** (i + 1), 0) / (1 - 1 / 2 ** octaves);
};

// → a tile: red its tone, green its height, blue its roughness, .5 as is.
const tile = (at) => {
  const data = new Uint8Array(N * N * 4);
  for (let y = 0, k = 0; y < N; y += 1)
    for (let x = 0; x < N; x += 1, k += 4) {
      const [tone, height, rough] = at(x / N, y / N);
      data[k] = Math.max(0, Math.min(255, tone * 255));
      data[k + 1] = Math.max(0, Math.min(255, height * 255));
      data[k + 2] = Math.max(0, Math.min(255, rough * 255));
      data[k + 3] = 255;
    }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
};

const TAU = Math.PI * 2;
const TILES = {
  // Grain along u, with the slow wander of a sawn board.
  wood: () => {
    const wander = cloud(3, 2, 3);
    const fine = noise(11, 256);
    const streak = noise(17, 64);
    return tile((u, v) => {
      const w = v + (wander(u, v) - 0.5) * 0.16;
      const rings = 0.5 + 0.5 * Math.sin(w * TAU * 9 + Math.sin(w * TAU * 3) * 2.2);
      const pores = streak(u * 0.12, w * 4) * 0.5 + fine(u * 0.06, v) * 0.5;
      const dark = pores > 0.66 ? (pores - 0.66) * 1.9 : 0;
      return [
        0.5 + (rings - 0.5) * 0.22 + (pores - 0.5) * 0.16 - dark * 0.4,
        0.62 - dark - rings * 0.05,
        0.5 + dark * 0.6 + (rings - 0.5) * 0.1,
      ];
    });
  },
  // Upholstery: over and under, a little uneven.
  weave: () => {
    const uneven = cloud(5, 8, 3);
    return tile((u, v) => {
      const n = 40;
      const x = u * n;
      const y = v * n;
      const over = (Math.floor(x) + Math.floor(y)) % 2 === 0;
      const across = Math.abs(Math.sin(x * Math.PI));
      const along = Math.abs(Math.sin(y * Math.PI));
      const h = over ? along ** 0.6 * (0.6 + 0.4 * across) : across ** 0.6 * (0.6 + 0.4 * along);
      const s = uneven(u, v);
      return [
        0.36 + h * 0.18 + (s - 0.5) * 0.18 + (over ? 0.02 : -0.02),
        0.2 + h * 0.6 + (s - 0.5) * 0.12,
        0.56,
      ];
    });
  },
  // Knitting: columns of little Vs.
  knit: () => {
    const uneven = cloud(23, 6, 3);
    return tile((u, v) => {
      const n = 22;
      const col = v * n;
      const cx = (col % 1) - 0.5;
      const row = u * n * 1.25 + Math.abs(cx) * 1.35;
      const stitch = Math.abs(Math.sin(row * Math.PI)) ** 0.7;
      const strand = Math.max(0, 1 - Math.abs(Math.abs(cx) - 0.24) * 4.2);
      const h = strand * (0.45 + 0.55 * stitch);
      return [0.33 + h * 0.23 + (uneven(u, v) - 0.5) * 0.12, 0.12 + h * 0.78, 0.58];
    });
  },
  denim: () => {
    const fade = cloud(29, 4, 4);
    const fleck = noise(31, 256);
    return tile((u, v) => {
      const twill = 0.5 + 0.5 * Math.sin((u + v * 0.55 * (N / 281.6)) * TAU * 52);
      return [
        0.38 + twill * 0.16 + (fade(u, v) - 0.5) * 0.3 + (fleck(u, v) - 0.5) * 0.14,
        0.3 + twill * 0.4,
        0.56,
      ];
    });
  },
  hair: () => {
    const strand = noise(37, 170);
    const lock = noise(41, 26);
    const sway = cloud(43, 3, 2);
    return tile((u, v) => {
      const x = v + (sway(u, v) - 0.5) * 0.09;
      const s = strand(x, u * 0.03);
      const l = lock(x, u * 0.08);
      return [0.3 + s * 0.24 + l * 0.18, 0.15 + s * 0.4 + l * 0.42, 0.42 + s * 0.16];
    });
  },
  carpet: () => {
    const tuft = noise(47, 190);
    const pile = cloud(53, 10, 3);
    return tile((u, v) => {
      const t = tuft(u, v);
      const p = pile(u, v);
      return [0.33 + t * 0.2 + (p - 0.5) * 0.08, t * 0.75 + p * 0.25, 0.6];
    });
  },
  plaster: () => {
    const wide = cloud(59, 4, 5);
    const grit = noise(61, 150);
    return tile((u, v) => {
      const w = wide(u, v);
      return [0.49 + (w - 0.5) * 0.09, 0.5 + (w - 0.5) * 0.5 + (grit(u, v) - 0.5) * 0.22, 0.52];
    });
  },
  skin: () => {
    const pore = noise(67, 128);
    const flush = cloud(71, 5, 3);
    return tile((u, v) => [
      0.48 + (flush(u, v) - 0.5) * 0.08,
      0.5 + (pore(u, v) - 0.5) * 0.4,
      0.5 + (flush(u, v) - 0.5) * 0.15,
    ]);
  },
  metal: () => {
    const brush = noise(73, 256);
    return tile((u, v) => {
      const b = brush(u * 0.02, v);
      return [0.47 + b * 0.06, 0.45 + b * 0.1, 0.42 + b * 0.16];
    });
  },
  leaf: () => {
    const mottle = cloud(79, 7, 3);
    return tile((u, v) => {
      const vein = Math.abs(Math.sin((v * 14 + Math.abs(u - 0.5) * 5) * Math.PI)) ** 6;
      return [0.42 + mottle(u, v) * 0.2 - vein * 0.05, 0.55 - vein * 0.35, 0.48];
    });
  },
  foliage: () => {
    const a = noise(83, 34);
    const b = noise(89, 80);
    return tile((u, v) => {
      const h = a(u, v) * 0.55 + b(u, v) * 0.45;
      return [0.16 + h * 0.62, h, 0.58];
    });
  },
  clay: () => {
    const c = cloud(97, 9, 4);
    return tile((u, v) => [0.45 + c(u, v) * 0.1, c(u, v), 0.5]);
  },
};

const tiles = new Map();
const tileOf = (name) => {
  if (!tiles.has(name)) tiles.set(name, TILES[name]());
  return tiles.get(name);
};

// size: how much of a thing one tile covers. bump: how deep. tone: how much
// it shows in the colour.
const KINDS = {
  wood: { tile: 'wood', size: 0.95, bump: 0.0016, tone: 0.72, roughness: 0.5 },
  weave: { tile: 'weave', size: 0.85, bump: 0.02, tone: 1, roughness: 0.95, sheen: 0.22 },
  knit: { tile: 'knit', size: 0.62, bump: 0.026, tone: 1.1, roughness: 0.96, sheen: 0.28 },
  denim: { tile: 'denim', size: 0.62, bump: 0.008, tone: 1.2, roughness: 0.92 },
  hair: { tile: 'hair', size: 0.55, bump: 0.02, tone: 1.15, roughness: 0.5 },
  carpet: { tile: 'carpet', size: 1.5, bump: 0.022, tone: 1, roughness: 1, sheen: 0.16 },
  plaster: { tile: 'plaster', size: 2.2, bump: 0.008, tone: 1, roughness: 0.93 },
  skin: { tile: 'skin', size: 0.5, bump: 0.0012, tone: 1, roughness: 0.56, sheen: 0.2 },
  metal: { tile: 'metal', size: 0.6, bump: 0.0006, tone: 1, roughness: 0.5, metalness: 0.85 },
  chrome: { tile: 'metal', size: 0.6, bump: 0, tone: 0.4, roughness: 0.16, metalness: 1 },
  leaf: { tile: 'leaf', size: 0.34, bump: 0.004, tone: 1, roughness: 0.46 },
  foliage: { tile: 'foliage', size: 1.5, bump: 0.12, tone: 1.2, roughness: 0.95 },
  clay: { tile: 'clay', size: 0.7, bump: 0.004, tone: 1, roughness: 0.82 },
  glaze: { tile: 'clay', size: 0.9, bump: 0.0008, tone: 0.5, roughness: 0.2 },
  plastic: { tile: 'clay', size: 0.5, bump: 0.0008, tone: 0.4, roughness: 0.42 },
  paint: { tile: 'plaster', size: 1.2, bump: 0.0015, tone: 0.6, roughness: 0.42 },
};

const VERTEX_HEAD = 'varying vec3 vAt;\nvarying vec3 vFacing;\n';
const FRAGMENT_HEAD = `
varying vec3 vAt;
varying vec3 vFacing;
uniform sampler2D uTile;
uniform float uScale, uBump, uTone;
vec3 sides;
// Upright faces take the tile turned, so that grain runs up them.
vec3 layer(vec3 p) {
  return texture2D(uTile, p.yz).rgb * sides.x + texture2D(uTile, p.xz).rgb * sides.y + texture2D(uTile, p.yx).rgb * sides.z;
}
`;

// 'wood:#c9a47a', or a plain colour for something painted.
export const of = (what) => {
  if (typeof what !== 'string') return what;
  const [kind, color] = what.includes(':') ? what.split(':') : ['paint', what];
  return stuff(kind, color);
};

const made = new Map();
export const stuff = (kind, color, extra = {}) => {
  const key = `${kind}|${color}|${JSON.stringify(extra)}`;
  if (made.has(key)) return made.get(key);
  const k = { ...KINDS[kind], ...extra };
  const Material = k.sheen ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new Material({ color, roughness: k.roughness, metalness: k.metalness ?? 0 });
  if (k.sheen) {
    m.sheen = k.sheen;
    m.sheenRoughness = 0.55;
    m.sheenColor = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35);
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTile: { value: tileOf(k.tile) },
      uScale: { value: 1 / k.size },
      uBump: { value: k.bump },
      uTone: { value: k.tone },
    });
    shader.vertexShader =
      VERTEX_HEAD +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vAt = (instanceMatrix * vec4(position, 1.0)).xyz;
        vFacing = mat3(instanceMatrix) * normal;
      #else
        vAt = position;
        vFacing = normal;
      #endif`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        sides = pow(abs(normalize(vFacing)), vec3(5.0));
        sides /= sides.x + sides.y + sides.z;
        vec3 grain = layer(vAt * uScale);
        diffuseColor.rgb *= max(vec3(0.0), vec3(1.0 + (grain.r - 0.5) * 2.0 * uTone));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (0.5 + grain.b), 0.05, 1.0);',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // The tile's height, as bumps on whatever shape this is.
          vec3 stepX = dFdx(vAt), stepY = dFdy(vAt);
          float far = clamp(1.0 - length(fwidth(vAt)) * uScale * 9.0, 0.0, 1.0);
          float dx = (layer((vAt + stepX) * uScale).g - grain.g) * uBump * far;
          float dy = (layer((vAt + stepY) * uScale).g - grain.g) * uBump * far;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          vec3 grad = sign(det) * (dx * r1 + dy * r2);
          normal = normalize(abs(det) * normal - grad);
        }`,
      );
  };
  m.customProgramCacheKey = () => `stuff${k.sheen ? 'p' : 's'}`;
  m.userData.stuff = true;
  made.set(key, m);
  return m;
};

// A floor of boards, each its own piece of the tree.
export const boards = () => {
  const S = 2048;
  const rows = 14;
  const h = S / rows;
  const [color, height, rough] = ['#c89f70', '#808080', '#8a8a8a'].map((base) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    return ctx;
  });
  const r = rand(9);
  for (let row = 0; row < rows; row += 1) {
    const y0 = row * h;
    const cuts = [r() * 500];
    while (cuts.at(-1) < S) cuts.push(cuts.at(-1) + 420 + r() * 520);
    cuts.pop();
    cuts.forEach((x0, i) => {
      const x1 = cuts[i + 1] ?? cuts[0] + S;
      const w = x1 - x0;
      // Drawn twice, so the last board carries on at the other edge.
      const [hue, sat, light, shine] = [28 + r() * 6, 36 + r() * 12, 55 + r() * 13, 118 + r() * 34];
      const lines = Array.from({ length: 46 }, () => [r(), r(), r(), r(), r()]);
      const knot = r() > 0.72 ? [r(), 0.25 + r() * 0.5, 6 + r() * 9] : null;
      for (const shift of [0, -S]) {
        for (const ctx of [color, height, rough]) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x0 + shift, y0, w, h);
          ctx.clip();
        }
        color.fillStyle = `hsl(${hue} ${sat}% ${light}%)`;
        color.fillRect(x0 + shift, y0, w, h);
        rough.fillStyle = `rgb(${shine} ${shine} ${shine})`;
        rough.fillRect(x0 + shift, y0, w, h);
        for (const [a, b, c, d, e] of lines) {
          const y = y0 + a * h;
          const bow = (b - 0.5) * 26;
          for (const [ctx, ink] of [
            [color, `hsl(${hue - 6} ${sat + 6}% ${light - 20 - c * 16}% / ${0.05 + d * 0.16})`],
            [height, `rgba(40,40,40,${0.05 + d * 0.16})`],
            [rough, `rgba(225,225,225,${d * 0.12})`],
          ]) {
            ctx.strokeStyle = ink;
            ctx.lineWidth = 0.7 + e * 2.4;
            ctx.beginPath();
            ctx.moveTo(x0 + shift - 4, y);
            ctx.bezierCurveTo(
              x0 + shift + w * 0.3,
              y + bow,
              x0 + shift + w * 0.7,
              y - bow * 0.6,
              x0 + shift + w + 4,
              y + bow * 0.4,
            );
            ctx.stroke();
          }
        }
        if (knot) {
          const [kx, ky, kr] = knot;
          for (let n = 5; n > 0; n -= 1) {
            color.strokeStyle = `hsl(${hue - 8} ${sat}% ${light - 26}% / ${0.34 - n * 0.045})`;
            color.lineWidth = 2;
            color.beginPath();
            color.ellipse(x0 + shift + kx * w, y0 + ky * h, kr * n * 0.75, kr * n * 0.34, 0, 0, 7);
            color.stroke();
          }
        }
        color.fillStyle = 'rgba(52,30,14,.6)';
        height.fillStyle = '#0c0c0c';
        rough.fillStyle = '#f0f0f0';
        for (const ctx of [color, height, rough]) {
          ctx.fillRect(x0 + shift, y0, 2.6, h);
          ctx.fillRect(x0 + shift, y0, w, 2.6);
          ctx.restore();
        }
      }
    });
  }
  const textures = [color, height, rough].map((ctx, i) => {
    const t = new THREE.CanvasTexture(ctx.canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / 5, 1 / 5);
    t.anisotropy = 16;
    if (i === 0) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  return new THREE.MeshStandardMaterial({
    map: textures[0],
    bumpMap: textures[1],
    bumpScale: 1.4,
    roughnessMap: textures[2],
    roughness: 0.82,
    side: THREE.DoubleSide,
  });
};

// What is on a screen: lines of something, never anyone's.
export const screen = () => {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 172;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#171a24';
  ctx.fillRect(0, 0, 256, 172);
  ctx.fillStyle = '#20242f';
  ctx.fillRect(0, 0, 52, 172);
  const r = rand(19);
  const inks = ['#7fb4ff', '#c79bff', '#8fd6a5', '#e6c07b', '#98a2b8', '#98a2b8'];
  for (let y = 12, deep = 0; y < 164; y += 9) {
    deep = Math.max(0, Math.min(4, deep + Math.round(r() * 2.6 - 1.3)));
    let x = 64 + deep * 11;
    for (let i = 0; i < 1 + r() * 4 && x < 236; i += 1) {
      const w = 10 + r() * 34;
      ctx.fillStyle = inks[(r() * 6) | 0];
      ctx.fillRect(x, y, Math.min(w, 244 - x), 3.4);
      x += w + 5;
    }
    if (y < 120) {
      ctx.fillStyle = '#5a6377';
      ctx.fillRect(8 + (y % 2) * 4, y, 16 + r() * 20, 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
