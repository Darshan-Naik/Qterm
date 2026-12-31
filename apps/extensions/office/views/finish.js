// The last steps of a picture: the soft darkness where things meet, then
// tone and a touch of depth at the edges.
import * as THREE from '../vendor/three.js';

const QUAD = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const DEPTH = `
uniform sampler2D tDepth;
uniform mat4 uBack;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 placeAt(vec2 uv) {
  vec4 p = uBack * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
`;

const OCCLUSION = `
${DEPTH}
uniform float uReach; // of a unit, on screen
const int COUNT = 14;
void main() {
  vec3 at = placeAt(vUv);
  if (-at.z > 150.0) { gl_FragColor = vec4(1.0); return; }
  // The nearer neighbour each way, so an edge does not bend the surface.
  vec3 l = at - placeAt(vUv - vec2(uTexel.x, 0.0)), r = placeAt(vUv + vec2(uTexel.x, 0.0)) - at;
  vec3 b = at - placeAt(vUv - vec2(0.0, uTexel.y)), t = placeAt(vUv + vec2(0.0, uTexel.y)) - at;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(b.z) < abs(t.z) ? b : t));
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float dark = 0.0;
  for (int i = 0; i < COUNT; i++) {
    float k = (float(i) + 0.5) / float(COUNT);
    float a = turn + float(i) * 2.3999632;
    float wide = i % 2 == 0 ? 0.75 : 0.26; // corners of the room, and creases
    vec2 off = vec2(cos(a), sin(a)) * sqrt(k) * wide * uReach / -at.z;
    vec3 d = placeAt(vUv + off * vec2(uTexel.x / uTexel.y, 1.0)) - at;
    float far = length(d);
    dark += max(0.0, dot(n, d / max(far, 1e-4)) - 0.09) * smoothstep(wide * 1.6, 0.0, far);
  }
  gl_FragColor = vec4(vec3(clamp(1.0 - dark / float(COUNT) * 2.5, 0.0, 1.0)), 1.0);
}`;

const FINISH = `
${DEPTH}
uniform sampler2D tColor, tDark;
uniform vec2 uDarkTexel;
uniform float uStrength;
void main() {
  vec4 color = texture2D(tColor, vUv);
  float here = placeAt(vUv).z;
  float sum = 0.0, weight = 0.0;
  for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) {
    vec2 uv = vUv + vec2(float(x), float(y)) * uDarkTexel;
    float w = exp(-abs(placeAt(uv).z - here) * 6.0);
    sum += texture2D(tDark, uv).r * w;
    weight += w;
  }
  float dark = mix(1.0, sum / max(weight, 1e-4), uStrength);
  // Light bounced off wood and cloth keeps the dark warm.
  color.rgb *= mix(vec3(dark), pow(vec3(dark), vec3(0.82, 0.95, 1.08)), 0.7);
  vec2 e = vUv - 0.5;
  color.rgb *= 1.0 - dot(e, e) * 0.34;
  gl_FragColor = vec4(color.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Finish {
  constructor(renderer) {
    this.renderer = renderer;
    this.color = new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType,
      samples: 4,
      depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType),
    });
    this.dark = new THREE.WebGLRenderTarget(4, 4, { format: THREE.RedFormat, depthBuffer: false });
    const shared = {
      tDepth: { value: this.color.depthTexture },
      uBack: { value: new THREE.Matrix4() },
      uTexel: { value: new THREE.Vector2() },
    };
    const make = (fragmentShader, uniforms, extra) =>
      new THREE.ShaderMaterial({
        vertexShader: QUAD,
        fragmentShader,
        uniforms: { ...shared, ...uniforms },
        depthTest: false,
        depthWrite: false,
        ...extra,
      });
    this.occlusion = make(OCCLUSION, { uReach: { value: 1 } }, { toneMapped: false });
    this.finish = make(FINISH, {
      tColor: { value: this.color.texture },
      tDark: { value: this.dark.texture },
      uDarkTexel: { value: new THREE.Vector2() },
      uStrength: { value: 0.95 },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.occlusion);
    this.quad.frustumCulled = false;
    this.flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize() {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.color.setSize(s.x, s.y);
    const [w, h] = [Math.ceil(s.x / 2), Math.ceil(s.y / 2)];
    this.dark.setSize(w, h);
    this.occlusion.uniforms.uTexel.value.set(1 / s.x, 1 / s.y);
    this.finish.uniforms.uDarkTexel.value.set(1 / w, 1 / h);
  }

  render(scene, camera) {
    const { renderer, quad, flat } = this;
    renderer.setRenderTarget(this.color);
    renderer.render(scene, camera);
    this.occlusion.uniforms.uBack.value.copy(camera.projectionMatrixInverse);
    this.occlusion.uniforms.uReach.value = camera.projectionMatrix.elements[5] / 2;
    quad.material = this.occlusion;
    renderer.setRenderTarget(this.dark);
    renderer.render(quad, flat);
    quad.material = this.finish;
    renderer.setRenderTarget(null);
    renderer.render(quad, flat);
  }
}
