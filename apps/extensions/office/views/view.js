// The camera: turns round the room, tips from nearly level to straight down,
// comes closer and goes along. It eases to where it is sent.
import * as THREE from '../vendor/three.js';

const FOV = 26;
export const HOME = { azimuth: 0.5, pitch: 0.62, zoom: 1 };
const LOW = 0.16;
const HIGH = 1.5;
const NEAREST = 9;
const FARTHEST = 0.55;

export class View {
  constructor() {
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 400);
    this.want = { ...HOME, x: 0, z: 0 };
    this.now = { ...this.want };
    this.base = 30;
    this.w = 1;
    this.h = 1;
    this.middle = { x: 0, z: 0 };
  }

  place(at = this.now) {
    const { camera } = this;
    const d = this.base / at.zoom;
    const flat = Math.cos(at.pitch) * d;
    const target = new THREE.Vector3(at.x, 0.7, at.z);
    camera.position.set(
      at.x + Math.sin(at.azimuth) * flat,
      0.7 + Math.sin(at.pitch) * d,
      at.z + Math.cos(at.azimuth) * flat,
    );
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }

  // As close as shows the whole room from the usual angle.
  fit(room, w, h) {
    const { camera } = this;
    Object.assign(this, { w, h, room });
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const corners = [];
    for (const x of [-0.1, room.W + 0.1])
      for (const z of [-0.1, room.D + 0.1])
        corners.push(
          new THREE.Vector3(x, x < 0 || z < 0 ? room.height * 0.93 : 0, z),
          new THREE.Vector3(x, 0, z),
        );
    const at = { ...HOME, x: room.W / 2, z: room.D / 2 };
    const v = new THREE.Vector3();
    let near = 8;
    let far = 220;
    for (let i = 0; i < 26; i += 1) {
      this.base = (near + far) / 2;
      let box;
      // Middle it on the screen, not on the floor.
      for (let k = 0; k < 4; k += 1) {
        this.place(at);
        box = [9, -9, 9, -9];
        for (const c of corners) {
          v.copy(c).project(camera);
          box = [Math.min(box[0], v.x), Math.max(box[1], v.x), Math.min(box[2], v.y), Math.max(box[3], v.y)];
        }
        const reach = Math.tan((FOV * Math.PI) / 360) * this.base;
        const side = ((box[0] + box[1]) / 2) * reach * camera.aspect;
        const deep = (((box[2] + box[3]) / 2) * reach) / Math.sin(at.pitch);
        at.x += Math.cos(at.azimuth) * side - Math.sin(at.azimuth) * deep;
        at.z += -Math.sin(at.azimuth) * side - Math.cos(at.azimuth) * deep;
      }
      const fits = box[0] > -0.985 && box[1] < 0.985 && box[2] > -0.965 && box[3] < 0.965;
      if (fits) far = this.base;
      else near = this.base;
    }
    this.base = far;
    const shift = { x: this.want.x - this.middle.x, z: this.want.z - this.middle.z };
    this.middle = { x: at.x, z: at.z };
    this.want.x = at.x + shift.x;
    this.want.z = at.z + shift.z;
    Object.assign(this.now, this.want);
    this.place();
  }

  keep() {
    const { want, room } = this;
    want.pitch = Math.min(HIGH, Math.max(LOW, want.pitch));
    want.zoom = Math.min(NEAREST, Math.max(FARTHEST, want.zoom));
    want.x = Math.min(room.W + 3, Math.max(-3, want.x));
    want.z = Math.min(room.D + 3, Math.max(-3, want.z));
  }

  turn(by, tip = 0) {
    this.want.azimuth += by;
    this.want.pitch += tip;
    this.keep();
  }

  // By what a point on the floor in the middle of the view would move.
  pan(px, py) {
    const unit = (2 * Math.tan((FOV * Math.PI) / 360) * (this.base / this.want.zoom)) / this.h;
    const side = px * unit;
    const deep = (py * unit) / Math.max(0.35, Math.sin(this.want.pitch));
    const { azimuth } = this.want;
    this.want.x += Math.cos(azimuth) * side + Math.sin(azimuth) * deep;
    this.want.z += -Math.sin(azimuth) * side + Math.cos(azimuth) * deep;
    this.keep();
  }

  // Toward what is under the pointer, which stays there.
  zoom(by, point) {
    const { want } = this;
    const before = want.zoom;
    want.zoom *= by;
    this.keep();
    if (!point) return;
    const k = 1 - before / want.zoom;
    want.x += (point.x - want.x) * k;
    want.z += (point.z - want.z) * k;
    this.keep();
  }

  look(x, z, zoom) {
    Object.assign(this.want, { x, z, zoom: Math.max(zoom, this.base / 26) });
    this.keep();
  }

  home() {
    // The short way round.
    const turns = Math.round((this.want.azimuth - HOME.azimuth) / (Math.PI * 2));
    Object.assign(this.want, HOME, {
      azimuth: HOME.azimuth + turns * Math.PI * 2,
      x: this.middle.x,
      z: this.middle.z,
    });
  }

  get resting() {
    return Object.keys(this.want).every((k) => Math.abs(this.want[k] - this.now[k]) < 0.0004);
  }

  // → whether it moved.
  update(dt, at_once) {
    if (this.resting) return false;
    const ease = at_once ? 1 : 1 - Math.exp(-dt * 14);
    for (const k of Object.keys(this.want)) this.now[k] += (this.want[k] - this.now[k]) * ease;
    if (this.resting) Object.assign(this.now, this.want);
    this.place();
    return true;
  }
}
