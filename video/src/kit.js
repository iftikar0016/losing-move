// The toy box: every prop in the film, made of paper, painted wood and snow.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;
export const step = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
export const smoother = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * k * (k * (k * 6 - 15) + 10); };
export const out = (a, b, x, p = 3) => 1 - (1 - clamp((x - a) / (b - a))) ** p;
export const back = (a, b, x, s = 1.7) => { const k = clamp((x - a) / (b - a)) - 1; return 1 + (s + 1) * k ** 3 + s * k * k; };
export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const shuffled = (n, seed) => { const r = rng(seed); const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Smooth, repeatable wobble. */
export const drift = (t, seed = 0) => Math.sin(t * 0.73 + seed * 1.7) * 0.5 + Math.sin(t * 1.31 + seed * 2.9) * 0.3 + Math.sin(t * 2.17 + seed * 4.1) * 0.2;

/* ---------- surfaces ---------- */
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
function grainMap(size, scale, seed, fibres) {
  const r = rng(seed);
  const t = new THREE.CanvasTexture(canvas(size, size, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    const d = g.getImageData(0, 0, w, h);
    for (let i = 0; i < d.data.length; i += 4) { const n = 128 + (r() - 0.5) * 70; d.data[i] = d.data[i + 1] = d.data[i + 2] = n; }
    g.putImageData(d, 0, 0);
    g.filter = 'blur(1.2px)'; g.drawImage(g.canvas, 0, 0); g.filter = 'none';
    for (let i = 0; i < fibres; i++) {
      g.strokeStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.05 + r() * 0.13})`; g.lineWidth = 0.6 + r() * 1.4;
      const x = r() * w; const y = r() * h; const a = r() * 7; const l = 8 + r() * 46;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 12, y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 12, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(scale, scale); t.anisotropy = 8;
  return t;
}
let maps;
const textures = () => (maps ??= { paper: grainMap(512, 1, 1, 900), snow: grainMap(512, 2, 2, 0) });
export const paper = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.92, metalness: 0, bumpMap: textures().paper, bumpScale: o.bump ?? 1.1, side: o.side ?? THREE.FrontSide });
export const paint = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: o.rough ?? 0.42, clearcoat: o.coat ?? 0.35, clearcoatRoughness: 0.35, bumpMap: textures().paper, bumpScale: 0.25 });
export const snowy = (o = {}) => new THREE.MeshStandardMaterial({ color: o.color ?? 0xdfe6f5, roughness: 0.82, bumpMap: textures().snow, bumpScale: o.bump ?? 1.6 });
export const glowing = (color, k = 4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false, fog: false });

export const mesh = (geometry, material, o = {}) => {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = o.cast ?? true; m.receiveShadow = o.receive ?? true;
  if (o.at) m.position.set(...o.at); if (o.turn) m.rotation.set(...o.turn); if (o.size) m.scale.set(...[].concat(o.size).length === 1 ? [o.size, o.size, o.size] : o.size);
  return m;
};
export const box = (w, h, d, material, o = {}) => mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(o.round ?? 0.05, w / 2.01, h / 2.01, d / 2.01)), material, o);
export const group = (...kids) => { const g = new THREE.Group(); g.add(...kids.filter(Boolean)); return g; };

/* ---------- windows: a little lit room behind each pane ---------- */
const PANE_V = `
  attribute float lit; attribute float seed; varying vec2 u; varying float vLit; varying float vSeed; varying float vDist;
  void main(){ u = uv; vLit = lit; vSeed = seed; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vDist = -p.z; gl_Position = projectionMatrix * p; }`;
const PANE_F = `
  uniform vec3 warm, warm2, cold, fogColor; uniform float power, fogDensity; varying vec2 u; varying float vLit; varying float vSeed; varying float vDist;
  float h(float n){ return fract(sin(n * 127.1) * 43758.5453); }
  float disc(vec2 p, vec2 c, vec2 r){ return smoothstep(1.06, 0.94, length((p - c) / r)); }
  void main(){
    float a = h(vSeed), b = h(vSeed + 1.3), c = h(vSeed + 2.7), d = h(vSeed + 4.1);
    vec2 lamp = vec2(0.25 + 0.5 * a, 0.62 + 0.2 * b);
    vec3 room = mix(warm, warm2, c) * (0.42 + 1.25 * exp(-6.0 * dot(u - lamp, u - lamp)));
    room *= 0.8 + 0.2 * step(0.08, u.y);
    float w = 0.13 + 0.13 * d; float edge = min(u.x, 1.0 - u.x);
    float curtain = smoothstep(w + 0.02, w - 0.02, edge) * step(0.25, b);
    room *= 1.0 - curtain * (0.42 + 0.16 * sin(u.x * 90.0 + vSeed));
    float s = 0.0;
    if (d > 0.72) { s = max(disc(u, vec2(0.5, 0.17), vec2(0.13, 0.15)), disc(u, vec2(0.5, 0.36), vec2(0.075, 0.075))); s = max(s, max(disc(u, vec2(0.455, 0.44), vec2(0.022, 0.05)), disc(u, vec2(0.545, 0.44), vec2(0.022, 0.05)))); }
    else if (d > 0.5) { for (int i = 0; i < 5; i++) { float k = float(i) - 2.0; s = max(s, disc(u, vec2(0.62 + k * 0.06, 0.3 + 0.05 * (2.0 - abs(k))), vec2(0.035, 0.13))); } s = max(s, disc(u, vec2(0.62, 0.1), vec2(0.09, 0.1))); }
    room *= 1.0 - 0.82 * s;
    vec3 night = cold * (0.35 + 0.9 * u.y) + vec3(0.05, 0.06, 0.1) * smoothstep(0.02, 0.0, abs(u.x - u.y * 0.5 - 0.35));
    vec3 col = mix(night, room * power, vLit);
    col = mix(fogColor, col, exp(-fogDensity * fogDensity * vDist * vDist));
    gl_FragColor = vec4(col, 1.0);
  }`;
export function panes(list, w, h, o = {}) {
  const g = new THREE.PlaneGeometry(w, h);
  const n = list.length; const lit = new Float32Array(n); const r = rng(o.seed ?? 5);
  g.setAttribute('lit', new THREE.InstancedBufferAttribute(lit, 1));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n }, () => r() * 100), 1));
  const m = new THREE.ShaderMaterial({ vertexShader: PANE_V, fragmentShader: PANE_F, toneMapped: false, uniforms: {
    warm: { value: new THREE.Color(o.warm ?? 0xffb45a) }, warm2: { value: new THREE.Color(o.warm2 ?? 0xffd694) }, cold: { value: new THREE.Color(o.cold ?? 0x0b0a1c) },
    power: { value: o.power ?? 3.4 }, fogColor: { value: new THREE.Color(0x1a1230) }, fogDensity: { value: 0 } } });
  const i = new THREE.InstancedMesh(g, m, n); const x = new THREE.Matrix4();
  list.forEach((p, k) => i.setMatrixAt(k, x.makeTranslation(...p)));
  i.castShadow = false; i.receiveShadow = false; i.frustumCulled = false;
  i.set = (k, v) => { lit[k] = v; g.attributes.lit.needsUpdate = true; };
  return i;
}

/* ---------- apartment houses ---------- */
export const WALLS = [['#7d4a6b', '#5d3350'], ['#4d6a8c', '#36506e'], ['#96584f', '#713e38'], ['#5f6b52', '#47523c'], ['#6a568f', '#4d3d6d']];
const ROWS = 8;
export function house(kind, o = {}) {
  const [wall, roof] = WALLS[kind % WALLS.length];
  const COLS = o.cols ?? 5; const px = 0.96; const W = COLS * px + 0.5; const base = 1.15; const top = 0.55; const py = 1.03; const ww = 0.6; const wh = 0.74; const H = base + ROWS * py + top; const D = 3.4;
  const g = new THREE.Group(); const face = paper(wall); const dark = paper(roof); const trim = paper(new THREE.Color(wall).lerp(new THREE.Color('#f2e2d2'), 0.55)); const snow = snowy();
  const s = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2, H), new THREE.Vector2(-W / 2, H)]);
  const spots = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = (c - (COLS - 1) / 2) * px; const y = base + (r + 0.5) * py;
    const p = new THREE.Path(); p.moveTo(x - ww / 2, y - wh / 2); p.lineTo(x - ww / 2, y + wh / 2); p.lineTo(x + ww / 2, y + wh / 2); p.lineTo(x + ww / 2, y - wh / 2); p.closePath(); s.holes.push(p);
    spots.push([x, y, D / 2 - 0.3]);
  }
  g.add(mesh(new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1, curveSegments: 1 }), face, { at: [0, 0, D / 2 - 0.26] }));
  g.add(box(W, H, D - 0.5, dark, { at: [0, H / 2, -0.26], round: 0.04 }));
  // window furniture, instanced
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), trim, spots.length * 2); const sills = new THREE.InstancedMesh(new RoundedBoxGeometry(ww + 0.16, 0.07, 0.17, 2, 0.02), trim, spots.length); const caps = new THREE.InstancedMesh(new RoundedBoxGeometry(ww + 0.14, 0.075, 0.15, 3, 0.036), snow, spots.length);
  const m = new THREE.Matrix4(); const q = new THREE.Quaternion();
  spots.forEach(([x, y, z], i) => {
    bars.setMatrixAt(i * 2, m.compose(V(x, y, z + 0.06), q, V(0.035, wh, 0.03))); bars.setMatrixAt(i * 2 + 1, m.compose(V(x, y + 0.08, z + 0.06), q, V(ww, 0.035, 0.03)));
    sills.setMatrixAt(i, m.compose(V(x, y - wh / 2 - 0.03, D / 2 + 0.07), q, V(1, 1, 1))); caps.setMatrixAt(i, m.compose(V(x, y - wh / 2 + 0.035, D / 2 + 0.08), q, V(1, 1, 1)));
  });
  [bars, sills, caps].forEach((i) => { i.castShadow = i !== bars; i.receiveShadow = true; g.add(i); });
  const windows = panes(spots, ww, wh, { seed: 11 + kind * 7, power: o.power }); g.add(windows);
  // street door with a number plate: the step this house stands for
  const door = group(box(0.95, 1.0, 0.1, paper('#2b1c2e'), { at: [0, 0.5, 0] }), box(0.7, 0.86, 0.08, paint(roof), { at: [0, 0.46, 0.05] }), mesh(new THREE.SphereGeometry(0.035, 12, 10), paint('#e9c77b'), { at: [0.24, 0.46, 0.11] }), box(1.35, 0.1, 0.5, trim, { at: [0, 1.08, 0.18] }), box(1.32, 0.08, 0.47, snow, { at: [0, 1.16, 0.18], round: 0.04 }), box(1.2, 0.12, 0.5, trim, { at: [0, 0.04, 0.24] }));
  door.position.z = D / 2 + 0.01; g.add(door);
  // roofs, as on the page
  const roofs = [
    () => [box(W + 0.24, 0.34, D + 0.2, dark, { at: [0, H + 0.17, 0] }), box(W + 0.2, 0.16, D + 0.16, snow, { at: [0, H + 0.41, 0], round: 0.08 }), mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.05, 24), paper('#8a6a55'), { at: [1.35, H + 1.35, -0.3] }), mesh(new THREE.ConeGeometry(0.78, 0.55, 24), snow, { at: [1.35, H + 2.12, -0.3] }), ...[-0.35, 0.35].map((k) => box(0.08, 0.6, 0.08, paper('#3a2a38'), { at: [1.35 + k, H + 0.6, -0.05] }))],
    () => { const t = new THREE.Shape([new THREE.Vector2(-W / 2 - 0.25, 0), new THREE.Vector2(W / 2 + 0.25, 0), new THREE.Vector2(0, 1.75)]); const u = new THREE.Shape([new THREE.Vector2(-W / 2 - 0.34, 0.04), new THREE.Vector2(0, 1.98), new THREE.Vector2(W / 2 + 0.34, 0.04), new THREE.Vector2(W / 2 + 0.2, 0.0), new THREE.Vector2(0, 1.76), new THREE.Vector2(-W / 2 - 0.2, 0.0)]); return [mesh(new THREE.ExtrudeGeometry(t, { depth: D + 0.1, bevelEnabled: false }), dark, { at: [0, H, -D / 2 - 0.05] }), mesh(new THREE.ExtrudeGeometry(u, { depth: D + 0.36, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }), snow, { at: [0, H, -D / 2 - 0.18] })]; },
    () => [box(W + 0.2, 0.3, D + 0.16, dark, { at: [0, H + 0.15, 0] }), box(W + 0.16, 0.16, D + 0.12, snow, { at: [0, H + 0.36, 0], round: 0.08 }), ...[-1.5, -0.95].map((x) => box(0.42, 1.3, 0.5, dark, { at: [x, H + 0.95, 0.1] })), box(1.15, 0.13, 0.62, snow, { at: [-1.22, H + 1.66, 0.1], round: 0.06 })],
    () => { const t = new THREE.Shape([new THREE.Vector2(-W / 2 - 0.12, 0), new THREE.Vector2(W / 2 + 0.12, 0), new THREE.Vector2(W / 2 - 0.62, 1.05), new THREE.Vector2(-W / 2 + 0.62, 1.05)]); return [mesh(new THREE.ExtrudeGeometry(t, { depth: D + 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }), dark, { at: [0, H, -D / 2 - 0.05] }), box(W - 0.9, 0.2, D + 0.25, snow, { at: [0, H + 1.14, 0], round: 0.1 })]; },
    () => [box(W + 0.2, 0.26, D + 0.16, dark, { at: [0, H + 0.13, 0] }), box(W + 0.16, 0.15, D + 0.12, snow, { at: [0, H + 0.32, 0], round: 0.07 }), box(1.5, 1.35, 1.6, face, { at: [1.2, H + 0.95, 0.1] }), box(1.66, 0.17, 1.76, snow, { at: [1.2, H + 1.7, 0.1], round: 0.08 })],
  ];
  g.add(...roofs[kind % roofs.length]());
  const spill = [2.4, 5.6].map((y) => { const l = new THREE.PointLight(0xffc995, 0, 11, 1.7); l.position.set(0, y, D / 2 + 1.9); g.add(l); return l; });
  g.userData = { W, H, D, windows, spots, spill, base };
  /** Light the first `n` windows of this house's own order; `amount(k)` may fade each one. */
  const order = shuffled(COLS * ROWS, 31 + kind);
  g.userData.light = (amount) => { let sum = 0; order.forEach((spot, k) => { const a = clamp(amount(k)); windows.set(spot, a); sum += a; }); spill.forEach((l) => { l.intensity = (sum / spots.length) * (o.spill ?? 19); }); return sum; };
  return g;
}

/* ---------- small things ---------- */
export function tree(height = 3, seed = 1) {
  const g = new THREE.Group(); const r = rng(seed); const green = paper('#2f4a48'); const snow = snowy();
  g.add(mesh(new THREE.CylinderGeometry(0.09, 0.13, height * 0.3, 8), paper('#4a332d'), { at: [0, height * 0.13, 0] }));
  for (let i = 0; i < 5; i++) { const k = i / 5; const w = height * 0.34 * (1 - k * 0.78); const y = height * (0.24 + k * 0.68); g.add(mesh(new THREE.ConeGeometry(w, height * 0.32, 9), green, { at: [0, y, 0], turn: [0, r() * 6, 0] })); g.add(mesh(new THREE.ConeGeometry(w * 0.8, height * 0.2, 9), snow, { at: [(r() - 0.5) * 0.05, y + height * 0.078, 0], turn: [0, r() * 6, 0] })); }
  return g;
}
export function lamp(height = 3.4) {
  const iron = paint('#241a2e', { rough: 0.5 }); const bulb = glowing('#ffc27a', 9); const g = group(mesh(new THREE.CylinderGeometry(0.05, 0.08, height, 10), iron, { at: [0, height / 2, 0] }), mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.16, 12), iron, { at: [0, 0.08, 0] }), mesh(new THREE.SphereGeometry(0.17, 18, 14), bulb, { at: [0, height + 0.16, 0], cast: false, receive: false }), mesh(new THREE.ConeGeometry(0.27, 0.16, 14), snowy(), { at: [0, height + 0.38, 0] }));
  const l = new THREE.PointLight(0xffb468, 15, 9, 1.8); l.position.set(0, height + 0.05, 0.25); g.add(l); g.userData = { light: l, bulb }; return g;
}
export function balloon(color = '#ff6f57', length = 2.2) {
  const p = []; for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI; const y = Math.cos(a); p.push(new THREE.Vector2(Math.sin(a) * (0.5 + 0.055 * y) * (1 + 0.04 * y), y * 0.6 - (y < -0.6 ? (-(y + 0.6)) * 0.16 : 0))); }
  const skin = new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.42, envMapIntensity: 3 });
  const body = group(mesh(new THREE.LatheGeometry(p.reverse(), 40), skin), mesh(new THREE.ConeGeometry(0.07, 0.11, 12), skin, { at: [0, -0.71, 0] }));
  const line = new THREE.Mesh(new THREE.BufferGeometry(), paper('#efe2d6')); line.castShadow = true;
  const g = group(body, line);
  g.userData.sway = (t, wind = 1, seed = 0) => {
    const x = (drift(t * 1.1, seed) * 0.32 + 0.12) * wind; const z = drift(t * 0.9, seed + 5) * 0.2 * wind; const top = V(x, length + drift(t * 1.7, seed + 9) * 0.04, z);
    body.position.copy(top).add(V(0, 0.75, 0)); body.rotation.set(z * 0.5, 0, -x * 0.45);
    const c = new THREE.CatmullRomCurve3([V(0, 0, 0), V(x * 0.1 + 0.08 * Math.sin(t), length * 0.33, z * 0.1), V(x * 0.5 - 0.06 * Math.sin(t * 1.2), length * 0.68, z * 0.5), top]); line.geometry.dispose(); line.geometry = new THREE.TubeGeometry(c, 20, 0.012, 5);
  };
  g.userData.sway(0); g.userData.body = body; return g;
}
/** A wooden peg doll. */
export function doll(o) {
  const h = o.height ?? 1.5; const skin = paint(o.skin ?? '#e9b48f'); const coat = paint(o.coat); const hair = paint(o.hair); const g = new THREE.Group();
  const p = [[0, 0], [0.33, 0], [0.35, 0.03], [0.345, 0.2], [0.29, 0.5], [0.215, 0.68], [0.15, 0.74], [0, 0.75]].map(([x, y]) => new THREE.Vector2(x * h, y * h));
  g.add(mesh(new THREE.LatheGeometry(new THREE.SplineCurve(p).getPoints(40), 40), coat));
  const head = new THREE.Group(); head.position.y = 0.86 * h; g.add(head);
  head.add(mesh(new THREE.SphereGeometry(0.2 * h, 36, 28), skin));
  head.add(mesh(new THREE.SphereGeometry(0.212 * h, 36, 24, 0, 7, 0, 1.55), hair, { turn: [-0.5, 0, 0], at: [0, 0.008 * h, -0.012 * h] }));
  if (o.bun) head.add(mesh(new THREE.SphereGeometry(0.088 * h, 20, 16), hair, { at: [0, 0.17 * h, -0.13 * h] }));
  if (o.plaits) [-1, 1].forEach((s) => { for (let i = 0; i < 3; i++) head.add(mesh(new THREE.SphereGeometry((0.056 - i * 0.008) * h, 14, 12), hair, { at: [s * (0.19 + i * 0.012) * h, (-0.05 - i * 0.075) * h, 0.0] })); head.add(mesh(new THREE.TorusGeometry(0.03 * h, 0.011 * h, 8, 14), paint('#ff6f57'), { at: [s * 0.215 * h, -0.21 * h, 0], turn: [1.57, 0, 0] })); });
  const ink = paint('#2a1a22', { rough: 0.25 }); [-1, 1].forEach((s) => { head.add(mesh(new THREE.SphereGeometry(0.019 * h, 12, 10), ink, { at: [s * 0.068 * h, 0.0, 0.187 * h] })); head.add(mesh(new THREE.CircleGeometry(0.03 * h, 18), new THREE.MeshStandardMaterial({ color: '#e07f6c', transparent: true, opacity: 0.5, roughness: 0.8 }), { at: [s * 0.108 * h, -0.052 * h, 0.17 * h], turn: [0, s * 0.56, 0], cast: false })); });
  if (o.scarf) g.add(mesh(new THREE.TorusGeometry(0.155 * h, 0.052 * h, 14, 32), paint(o.scarf, { rough: 0.8, coat: 0 }), { at: [0, 0.715 * h, 0], turn: [1.57, 0, 0] }), box(0.1 * h, 0.27 * h, 0.05 * h, paint(o.scarf, { rough: 0.8, coat: 0 }), { at: [0.09 * h, 0.58 * h, 0.215 * h], turn: [-0.32, 0, -0.12], round: 0.02 }));
  if (o.buttons) for (let i = 0; i < 3; i++) g.add(mesh(new THREE.SphereGeometry(0.017 * h, 10, 8), paint('#f4e6d6'), { at: [0, (0.5 - i * 0.12) * h, (0.292 + i * 0.026) * h] }));
  if (o.hat) head.add(group(mesh(new THREE.ConeGeometry(0.1 * h, 0.25 * h, 24), paint('#ffd36a'), { at: [0, 0.29 * h, 0] }), mesh(new THREE.SphereGeometry(0.032 * h, 14, 12), paint('#ff6f57', { rough: 0.9 }), { at: [0, 0.42 * h, 0] })));
  g.userData.head = head; return g;
}
export const maya = (h = 1.5) => doll({ height: h, coat: '#d9a441', hair: '#3b2430', skin: '#d99e78', scarf: '#ff6f57', bun: true, buttons: true });
export const girl = (h = 1.05) => doll({ height: h, coat: '#7fb0c9', hair: '#4a2c30', skin: '#d99e78', plaits: true, hat: true });
export const suitcase = () => group(box(0.72, 0.52, 0.27, paint('#a4483f'), { at: [0, 0.32, 0], round: 0.06 }), ...[-0.2, 0.2].map((x) => box(0.05, 0.53, 0.29, paint('#e6c79c'), { at: [x, 0.32, 0], round: 0.02 })), mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 20, Math.PI), paint('#3a2430'), { at: [0, 0.58, 0] }));

export function cottage() {
  const g = new THREE.Group(); const wall = paper('#efd9bf'); const roof = paper('#a4483f'); const snow = snowy(); const wood = paint('#6d4038'); const cream = paper('#fbeedd');
  const W = 4.2; const H = 2.35; const D = 3.1; const rise = 1.9;
  const gable = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(D / 2, H), new THREE.Vector2(0, H + rise), new THREE.Vector2(-D / 2, H)]);
  const front = new THREE.Shape([new THREE.Vector2(-W / 2, 0), new THREE.Vector2(W / 2, 0), new THREE.Vector2(W / 2, H), new THREE.Vector2(-W / 2, H)]); const spots = [[-1.28, 1.28, D / 2 - 0.16], [1.28, 1.28, D / 2 - 0.16]]; const ww = 0.86; const wh = 0.92;
  spots.forEach(([x, y]) => { const p = new THREE.Path(); p.moveTo(x - ww / 2, y - wh / 2); p.lineTo(x - ww / 2, y + wh / 2); p.lineTo(x + ww / 2, y + wh / 2); p.lineTo(x + ww / 2, y - wh / 2); p.closePath(); front.holes.push(p); });
  g.add(mesh(new THREE.ExtrudeGeometry(front, { depth: 0.2, bevelEnabled: false }), wall, { at: [0, 0, D / 2 - 0.2] }));
  g.add(mesh(new THREE.ExtrudeGeometry(gable, { depth: W, bevelEnabled: false }), wall, { at: [-W / 2, 0, -0.22], turn: [0, Math.PI / 2, 0], size: [0.86, 1, 1] }));
  const slope = Math.atan2(rise, D / 2); const len = Math.hypot(rise, D / 2) + 0.55;
  [1, -1].forEach((s) => { const n = group(box(W + 0.7, 0.16, len, roof, { round: 0.04 }), box(W + 0.78, 0.2, len * 0.96, snow, { at: [0, 0.17, -0.06], round: 0.09 })); n.position.set(0, H + rise / 2 - 0.1, s * (D / 4 + 0.1)); n.rotation.x = s * slope; if (s < 0) n.rotation.set(-slope, 0, 0); g.add(n); });
  g.add(box(0.5, 1.5, 0.5, paper('#8d5a4d'), { at: [1.3, H + rise + 0.05, -0.45] }), box(0.66, 0.16, 0.66, snow, { at: [1.3, H + rise + 0.86, -0.45], round: 0.07 }));
  const hinge = new THREE.Group(); hinge.position.set(-0.39, 0, 0.1); const leaf = group(box(0.78, 1.56, 0.08, wood, { at: [0, 0.79, 0] }), mesh(new THREE.TorusGeometry(0.2, 0.065, 10, 28), paper('#3f5f4b'), { at: [0, 1.17, 0.08] }), mesh(new THREE.SphereGeometry(0.04, 12, 10), paint('#e9c77b'), { at: [0.27, 0.74, 0.08] }), ...[0, 1.3, 2.6, 3.9, 5.2].map((a) => mesh(new THREE.SphereGeometry(0.03, 8, 8), paint('#ff6f57'), { at: [Math.cos(a) * 0.2, 1.17 + Math.sin(a) * 0.2, 0.14] }))); leaf.position.x = 0.39; hinge.add(leaf);
  const hall = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 1.56), glowing('#ffb866', 1.7)); hall.position.set(0, 0.79, 0.07); const doorLight = new THREE.PointLight(0xffb866, 0, 8, 1.6); doorLight.position.set(0, 0.9, 0.7); const door = group(box(0.98, 0.1, 0.16, cream, { at: [0, 1.66, 0.04] }), ...[-0.44, 0.44].map((x) => box(0.1, 1.7, 0.16, cream, { at: [x, 0.85, 0.04] })), hall, hinge, doorLight); door.position.z = D / 2; g.add(door);
  g.add(box(1.5, 0.14, 0.75, cream, { at: [0, 0.05, D / 2 + 0.4] }), box(1.44, 0.07, 0.68, snow, { at: [0, 0.14, D / 2 + 0.42], round: 0.03 }));
  const windows = panes(spots, ww, wh, { seed: 3, power: 4.2 }); windows.geometry.attributes.seed.array.set([10.4, 37.2]); g.add(windows);
  spots.forEach(([x, y]) => { g.add(box(0.05, wh, 0.05, cream, { at: [x, y, D / 2 - 0.07] }), box(ww, 0.05, 0.05, cream, { at: [x, y + 0.06, D / 2 - 0.07] }), box(ww + 0.24, 0.09, 0.22, cream, { at: [x, y - wh / 2 - 0.05, D / 2 + 0.07] }), box(ww + 0.2, 0.09, 0.2, snow, { at: [x, y - wh / 2 + 0.03, D / 2 + 0.08], round: 0.04 })); [-1, 1].forEach((s) => g.add(box(0.24, wh + 0.12, 0.06, wood, { at: [x + s * (ww / 2 + 0.16), y, D / 2 + 0.04] }))); });
  const spill = [-1.28, 1.28].map((x) => { const l = new THREE.PointLight(0xffae5c, 0, 9, 1.7); l.position.set(x, 1.1, D / 2 + 1.0); g.add(l); return l; });
  // birthday bunting under the eaves
  const colours = ['#ff6f57', '#ffd36a', '#7fb0c9', '#a9d8b8', '#c98bb6']; const flags = new THREE.Group(); for (let i = 0; i < 13; i++) { const k = i / 12; const x = lerp(-W / 2, W / 2, k); const y = H - 0.12 - Math.sin(k * Math.PI * 3) ** 2 * 0.17; const f = mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.12, 0), new THREE.Vector2(0.12, 0), new THREE.Vector2(0, -0.27)])), paper(colours[i % 5], { side: THREE.DoubleSide }), { at: [x, y, D / 2 + 0.16] }); f.userData.k = i; flags.add(f); } g.add(flags);
  g.userData = { open: (k) => { hinge.rotation.y = -1.9 * k; hall.visible = k > 0.01; doorLight.intensity = 9 * k; }, windows, spill, flags, chimney: V(1.3, H + rise + 1.0, -0.45), H, D, light: (a) => { windows.set(0, a); windows.set(1, a); spill.forEach((l) => { l.intensity = a * 16; }); }, breeze: (t) => flags.children.forEach((f) => { f.rotation.x = -0.12 + 0.16 * Math.sin(t * 2.4 + f.userData.k * 0.8); }) };
  return g;
}

/** Soft things that are drawn as discs the size the lens would blur them to: snow, far lights, smoke. */
const DUST_V = `
  attribute vec3 seed; attribute vec3 tint; uniform mat4 stillView, stillProj; uniform float time, lensR, focus, resY, size, fall, gust, spin; uniform vec3 boxMin, boxSize; varying float vA; varying vec3 vC; varying float vSoft;
  void main(){
    vec3 p = position; vC = tint;
    if (fall > 0.0) {
      vec3 q = seed; float sp = 0.6 + 0.8 * fract(q.x * 91.7);
      q.y = fract(q.y - time * fall * sp / boxSize.y); q.x = fract(q.x + (time * gust * (0.6 + 0.8 * fract(q.z * 47.3)) + 0.35 * sin(time * spin * (0.7 + sp) + q.z * 40.0)) / boxSize.x); q.z = fract(q.z + 0.3 * cos(time * spin * 0.8 + q.x * 30.0) / boxSize.z);
      p = boxMin + q * boxSize;
    }
    vec4 e = stillView * modelMatrix * vec4(p, 1.0); float d = -e.z; gl_Position = stillProj * e;
    float px = stillProj[1][1] * resY * 0.5; float r = size * seed.z * px / d; float coc = lensR * abs(d - focus) / (focus * d) * px; float R = sqrt(r * r + coc * coc) + 0.75;
    gl_PointSize = min(R * 2.0, 500.0); vA = min(1.0, (r * r + 0.3) / (R * R)); vSoft = clamp(coc / (r + 1.0), 0.0, 1.0);
    if (d < 0.3) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const DUST_F = `uniform float power, ring; varying float vA; varying vec3 vC; varying float vSoft; void main(){ vec2 c = gl_PointCoord * 2.0 - 1.0; float d = length(c); float soft = smoothstep(1.0, 0.0, d); float disc = smoothstep(1.0, 0.86, d) * (1.0 + ring * smoothstep(0.55, 0.95, d)); float a = mix(soft * soft * 1.8, disc, vSoft); if (a < 0.002) discard; gl_FragColor = vec4(vC * power * a * vA, 1.0); }`;
export function dust(points, o = {}) {
  const n = points.length; const g = new THREE.BufferGeometry(); const c = new THREE.Color();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.flatMap((p) => p.at ?? [0, 0, 0])), 3)); g.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(points.flatMap((p) => p.seed ?? [0, 0, p.size ?? 1])), 3)); g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(points.flatMap((p) => { c.set(p.tint ?? '#ffffff'); c.multiplyScalar(p.power ?? 1); return [c.r, c.g, c.b]; })), 3));
  const u = { stillView: { value: new THREE.Matrix4() }, stillProj: { value: new THREE.Matrix4() }, time: { value: 0 }, lensR: { value: 0 }, focus: { value: 10 }, resY: { value: 1080 }, size: { value: o.size ?? 0.03 }, fall: { value: o.fall ?? 0 }, gust: { value: o.gust ?? 0 }, spin: { value: o.spin ?? 1 }, boxMin: { value: V(...(o.min ?? [0, 0, 0])) }, boxSize: { value: V(...(o.box ?? [1, 1, 1])) }, power: { value: o.power ?? 1 }, ring: { value: o.ring ?? 0.5 } };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: DUST_V, fragmentShader: DUST_F, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 5; m.userData.lens = u; return m;
}
export function snowfall(n, min, size, o = {}) { const r = rng(o.seed ?? 8); return dust(Array.from({ length: n }, () => ({ seed: [r(), r(), 0.35 + r() * 0.65], tint: '#dfe8ff' })), { min, box: size, fall: 0.7, gust: 0.35, size: 0.028, power: 0.5, ...o }); }
/** Far-away town lights. */
export function bokeh(n, min, size, o = {}) { const r = rng(o.seed ?? 4); const c = o.colours ?? ['#ffb35c', '#ffd08a', '#ff8f6b', '#fff0c8', '#9fc3ff']; return dust(Array.from({ length: n }, () => ({ at: [min[0] + r() * size[0], min[1] + r() * r() * size[1], min[2] + r() * size[2]], size: 0.5 + r() * 0.8, tint: c[Math.floor(r() * c.length)], power: 0.4 + r() })), { size: 0.09, power: 5, ring: 0.7, ...o }); }

/** Rolling snow-covered ground. height(x, z) shapes it. */
export function ground(w, d, height, o = {}) {
  const g = new THREE.PlaneGeometry(w, d, o.seg ?? 160, o.segZ ?? o.seg ?? 160); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i) + (o.x ?? 0), p.getZ(i) + (o.z ?? 0))); g.computeVertexNormals();
  const m = mesh(g, o.material ?? snowy({ bump: 2.2 }), { cast: true }); m.position.set(o.x ?? 0, 0, o.z ?? 0); return m;
}
export const bumps = (x, z) => 0.09 * Math.sin(x * 0.9 + z * 0.4) * Math.cos(z * 0.7 - x * 0.2) + 0.05 * Math.sin(x * 2.1 - z * 1.3) + 0.025 * Math.sin(x * 4.7 + z * 3.9);

/** Sky dome. `dawn` 0 is deep night, 1 is sunrise. `turn` slides the dawn side around the horizon. */
export function sky(o = {}) {
  const u = { top: { value: new THREE.Color('#0d0820') }, mid: { value: new THREE.Color('#2a1b52') }, low: { value: new THREE.Color('#5c4b8e') }, warm: { value: new THREE.Color('#f3a07c') }, gold: { value: new THREE.Color('#ffd9a0') }, dawn: { value: o.dawn ?? 0 }, side: { value: o.side ?? 0 }, stars: { value: o.stars ?? 1 }, time: { value: 0 }, power: { value: o.power ?? 0.5 }, moon: { value: V(...(o.moon ?? [-0.35, 0.5, -0.8])).normalize() }, moonPower: { value: o.moonPower ?? 1 }, moonSize: { value: 1 }, sun: { value: V(1, 0.05, 0) }, sunPower: { value: 0 } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: u, vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, mid, low, warm, gold, moon, sun; uniform float sunPower, dawn, side, stars, time, power, moonPower, moonSize; varying vec3 d;
      float h(vec3 p){ p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
      void main(){
        vec3 n = normalize(d); float y = max(n.y, 0.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.28, y)); c = mix(c, top, smoothstep(0.18, 0.85, y));
        float toward = 0.5 + 0.5 * dot(normalize(vec2(n.x, n.z) + 1e-5), vec2(cos(side), sin(side)));
        float glow = dawn * pow(toward, 1.6);
        c = mix(c, warm, glow * smoothstep(0.42, 0.0, y)); c = mix(c, gold, glow * glow * smoothstep(0.17, 0.0, y));
        vec3 g = floor(n * 230.0); float s = h(g); vec3 f = fract(n * 230.0) - 0.5; float tw = 0.7 + 0.3 * sin(time * (1.5 + 3.0 * h(g + 3.0)) + s * 60.0);
        c += stars * step(0.9975, s) * smoothstep(0.32, 0.0, length(f)) * tw * (1.2 + 5.0 * h(g + 9.0)) * smoothstep(0.03, 0.3, y) * (1.0 - glow) * vec3(0.9, 0.95, 1.1);
        float md = acos(clamp(dot(n, moon), -1.0, 1.0)) / moonSize; vec3 mc = vec3(1.0, 0.93, 0.84);
        float face = smoothstep(0.0405, 0.0385, md); vec3 mu = normalize(cross(moon, vec3(0.0, 1.0, 0.0))); vec3 mv = cross(mu, moon); vec2 mp = vec2(dot(n, mu), dot(n, mv)) / (0.04 * moonSize);
        float crater = 0.12 * smoothstep(0.35, 0.0, length(mp - vec2(-0.3, 0.25))) + 0.1 * smoothstep(0.28, 0.0, length(mp - vec2(0.32, -0.2))) + 0.08 * smoothstep(0.22, 0.0, length(mp - vec2(0.1, 0.45)));
        c += mc * moonPower * (face * (7.0 - 14.0 * crater) + 0.5 * exp(-md * 16.0) + 0.16 * exp(-md * 4.5));
        float sd = acos(clamp(dot(n, sun), -1.0, 1.0)); c += sunPower * (vec3(1.0, 0.82, 0.52) * 34.0 * smoothstep(0.034, 0.030, sd) + vec3(1.0, 0.55, 0.28) * (1.5 * exp(-sd * 15.0) + 0.5 * exp(-sd * 4.2)));
        gl_FragColor = vec4(c * power, 1.0);
      }` })); m.frustumCulled = false; m.renderOrder = -10; m.userData = u; return m;
}
/** The two lights Stage moves for each exposure. */
export function lights(scene, o = {}) {
  const dome = new THREE.DirectionalLight(o.domeColor ?? 0x7c86d8, o.dome ?? 1.4); dome.castShadow = true; dome.shadow.mapSize.set(1536, 1536); dome.shadow.bias = -0.0008; dome.shadow.normalBias = 0.03; const r = o.reach ?? 22; Object.assign(dome.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 160 }); dome.userData.distance = 70; dome.target.position.set(...(o.at ?? [0, 0, 0]));
  const key = new THREE.DirectionalLight(o.keyColor ?? 0xb8c4ff, o.key ?? 1.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 200 }); key.userData = { from: V(...(o.from ?? [-30, 36, 22])).add(dome.target.position), size: o.soft ?? 2.4 }; key.target.position.copy(dome.target.position);
  const fill = new THREE.AmbientLight(o.fillColor ?? 0x4a4080, o.fill ?? 0.35); scene.add(dome, dome.target, key, key.target, fill); return { sky: dome, key, fill };
}

/** What shiny things reflect: a dark room with a tall window, a warm lamp and a strip light. */
export function reflections(renderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color('#1b1530'); const add = (color, k, w, h, at) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(...at); m.lookAt(0, 0, 0); s.add(m); };
  add('#cfd8ff', 9, 3.2, 4.6, [-6, 4, 5]); add('#ffcf9a', 7, 3, 2, [6, 5, 3]); add('#8f86d6', 1.6, 16, 5, [0, 9, 0]); add('#ff9c7a', 1.5, 9, 2, [2, 1, -8]); const g = new THREE.PMREMGenerator(renderer); const t = g.fromScene(s, 0.035).texture; g.dispose(); return t;
}

/** Point a sky's sun: compass angle in radians, height in degrees. */
export const aimSun = (dome, side, height, power) => { const e = height * Math.PI / 180; dome.userData.sun.value.set(Math.cos(side) * Math.cos(e), Math.sin(e), Math.sin(side) * Math.cos(e)); dome.userData.sunPower.value = power; };

/** Replace small glowing meshes with points that are blurred by formula. Returns the points, to add to the scene and to `soft`. */
export function lampsToPoints(root, o = {}) {
  root.updateMatrixWorld(true); const list = []; const c = V(0, 0, 0); const q = new THREE.Vector3();
  root.traverse((m) => { if (!m.isMesh || !m.material.isMeshBasicMaterial || m.userData.keep) return; m.geometry.computeBoundingSphere(); m.getWorldPosition(c); m.getWorldScale(q); const k = m.material.color; const top = Math.max(k.r, k.g, k.b); list.push({ at: c.toArray(), size: m.geometry.boundingSphere.radius * q.x, tint: k.clone().multiplyScalar(1 / top), power: top }); m.visible = false; });
  return dust(list, { size: 1, power: o.power ?? 0.9, ring: o.ring ?? 0.3 });
}
