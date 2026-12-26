// A frozen road that reflects the street, softly.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

export function ice(w, d, o = {}) {
  const shader = {
    name: 'Ice',
    uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, jitter: { value: new THREE.Vector2() }, strength: { value: o.strength ?? 0.55 }, base: { value: new THREE.Color(o.base ?? '#120d24') }, frost: { value: new THREE.Color(o.frost ?? '#3b3766') }, half_: { value: new THREE.Vector2(w / 2, d / 2) } },
    vertexShader: 'uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW; varying vec2 vL; void main(){ vUv = textureMatrix * vec4(position, 1.0); vL = position.xy; vec4 q = modelMatrix * vec4(position, 1.0); vW = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }',
    fragmentShader: `uniform vec3 color, base, frost; uniform sampler2D tDiffuse; uniform vec2 jitter, half_; uniform float strength; varying vec4 vUv; varying vec3 vW; varying vec2 vL;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.0, k = 0.5; for (int i = 0; i < 5; i++) { a += k * n(p); p = p * 2.03 + 7.1; k *= 0.5; } return a; }
      void main(){
        vec2 p = vW.xz; float rough = fbm(p * 0.55); vec2 wob = (vec2(fbm(p * 1.7 + 3.0), fbm(p * 1.7 + 9.0)) - 0.5) * 0.035;
        vec2 uv = vUv.xy / vUv.w + wob + jitter * (0.35 + 1.3 * rough);
        vec3 r = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).rgb;
        vec3 v = normalize(cameraPosition - vW); float f = 0.12 + 0.88 * pow(1.0 - max(v.y, 0.0), 3.0);
        float snow = smoothstep(0.52, 0.72, fbm(p * vec2(0.5, 0.9) + 20.0));
        vec3 c = mix(base, frost, 0.25 + 0.5 * rough) * 0.34 + r * f * strength * (1.0 - 0.85 * snow); c = mix(c, frost * 0.62, snow * 0.6);
        vec2 e = smoothstep(half_, half_ - vec2(1.6), abs(vL)); gl_FragColor = vec4(c, e.x * e.y);
      }`,
  };
  const m = new Reflector(new THREE.PlaneGeometry(w, d), { shader, textureWidth: o.res ?? 1280, textureHeight: Math.round((o.res ?? 1280) * 9 / 16), clipBias: 0.002, multisample: 0 });
  m.material.transparent = true; m.material.toneMapped = false; m.rotation.x = -Math.PI / 2;
  // each exposure sees the reflection a little displaced: averaged, that is a rough, glossy surface
  m.userData.settle = (i) => { const a = (i * 0.7548776662466927) % 1; const b = (i * 0.5698402909980532) % 1; m.material.uniforms.jitter.value.set((a - 0.5) * 0.014, (b - 0.5) * 0.075); };
  return m;
}
