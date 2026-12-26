// The street: one house per step, one window per replay, and the cottage at the end of it.
// Sentry's trace hangs over the empty lots like a drive-in screen; its steps fly down and become houses.
import * as THREE from 'three';
import * as K from '../kit.js';
import { ice } from '../ice.js';

export const GAP = 8.2;
export const HOME = [4 * GAP + 3.2, 1.05, 0.6];
const load = (url) => new Promise((ok, no) => new THREE.TextureLoader().load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; ok(t); }, undefined, no));
const files = { ...Object.fromEntries(['trace', 'conversation', 'span', 'replay'].map((n) => [n, `/assets/sentry/${n}.png`])), ...Object.fromEntries(['side-step3', 'take-1', 'take-1-hover', 'take-2', 'take-4'].map((n) => [n, `/assets/page/${n}.png`])) };
export const pictures = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([n, f]) => [n, await load(f)])));

/** A lit screen showing a real capture. `crop` is [x, y, w, h] in the picture's own pixels. */
export function screen(texture, width, { crop, power = 1.25, frame = true, radius = 0.0 } = {}) {
  const W = texture.image.width; const H = texture.image.height; const [x, y, w, h] = crop ?? [0, 0, W, H]; const height = (width * h) / w; const g = new THREE.Group(); const geo = new THREE.PlaneGeometry(width, height); const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / W, 1 - (y + (1 - uv.getY(i)) * h) / H);
  const m = new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color(power, power, power), toneMapped: false, fog: false }); const face = new THREE.Mesh(geo, m); face.position.z = 0.02; g.add(face);
  if (frame) g.add(K.box(width + 0.16, height + 0.16, 0.12, K.paint('#17111f', { rough: 0.3 }), { at: [0, 0, -0.05], round: 0.05 }));
  g.userData = { width, height, face, material: m, power(k) { m.color.setScalar(k); }, spot: (px, py) => new THREE.Vector3(((px - x) / w - 0.5) * width, (0.5 - (py - y) / h) * height, 0.03) }; return g;
}

export function street() {
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x2a1d4a, 0.0105); const dome = K.sky({ dawn: 0.6, side: 0.32, power: 0.46, moon: [-0.42, 0.4, -0.81] }); scene.add(dome);
  const at = [12, 2, 0]; const L = K.lights(scene, { at, reach: 30, dome: 0.9, domeColor: 0x7f86e0, key: 0.95, keyColor: 0xaebcff, from: [-26, 34, 30], fill: 0.22 });
  const houses = [0, 1, 2, 3].map((i) => { const h = K.house(i); h.position.set(i * GAP, 0, 0); h.rotation.y = [0.05, -0.03, 0.04, -0.05][i]; scene.add(h); return h; });
  const home = K.cottage(); home.position.set(...HOME); home.rotation.y = -0.32; scene.add(home); const red = K.balloon(); home.add(red); red.position.set(0.86, 0.12, 2.35); home.add(K.group(K.box(0.09, 0.9, 0.09, K.paint('#6d4038'), { at: [0.86, 0.35, 2.35], round: 0.02 }), K.box(0.15, 0.06, 0.15, K.snowy(), { at: [0.86, 0.82, 2.35], round: 0.025 })));
  const hx = HOME[0]; const hill = (x, z) => 1.15 * Math.exp(-(((x - hx) / 5.4) ** 2 + ((z - 0.6) / 5) ** 2));
  const bank = (x, z) => K.bumps(x, z) * (1 - 0.75 * Math.exp(-(((x - hx) / 2.6) ** 2 + ((z - 2) / 2.4) ** 2))) + hill(x, z) + 0.34 * K.step(3.6, 2.6, z) * (0.6 + 0.4 * Math.sin(x * 1.3)) * 0.4 + (z > 9.6 ? 0.42 * K.step(9.6, 11.2, z) + 0.2 * Math.sin(x * 0.8) * K.step(9.6, 12, z) : 0) - 0.12 * K.step(3.4, 4.2, z) * K.step(10, 9.2, z);
  scene.add(K.ground(110, 50, bank, { x: 18, z: 2, seg: 300, segZ: 140 })); const road = ice(74, 7.2, { strength: 0.8 }); road.position.set(16, 0.03, 6.7); scene.add(road);
  // the town behind
  const r = K.rng(12); const back = new THREE.Group(); const spots = [];
  for (let i = 0; i < 30; i++) { const w = 3 + r() * 3; const h = 4 + r() * 8; const x = -22 + i * 2.9 + r(); const z = -13 - r() * 17; const c = new THREE.Color(K.WALLS[i % 5][1]).lerp(new THREE.Color('#2c2048'), 0.55); if (Math.abs(x - hx) < 7) continue; back.add(K.box(w, h, 3, K.paper(c), { at: [x, h / 2 - 0.4, z] }), K.box(w + 0.2, 0.3, 3.1, K.snowy(), { at: [x, h - 0.3, z], round: 0.12 })); for (let k = 0; k < h * 1.7; k++) if (r() > 0.42) spots.push([x + (r() - 0.5) * (w - 0.8), 0.9 + r() * (h - 2), z + 1.53]); }
  scene.add(back); const far = K.panes(spots, 0.42, 0.52, { seed: 77, power: 2.0 }); spots.forEach((_, i) => far.set(i, 0.55 + 0.45 * r())); far.material.uniforms.fogDensity.value = 0.0105; far.material.uniforms.fogColor.value.set(0x140c2a); scene.add(far);
  for (let i = 0; i < 5; i++) scene.add(K.mesh(new THREE.SphereGeometry(1, 40, 20), K.snowy({ color: '#5b5590' }), { at: [-30 + i * 30, -9, -62 - (i % 2) * 14], size: [34, 17 + (i % 2) * 5, 14], cast: false }));
  // life at street level
  const lamps = [-3.9, 4.1, 12.4, 20.4, 28.6].map((x, i) => { const l = K.lamp(3.3); l.position.set(x, 0.05, 3.15 + 0.2 * (i % 2)); scene.add(l); return l; });
  [[-7, -1, 4.2], [-9.4, 2, 3.2], [29.2, -3.4, 4.4], [30.4, -5.4, 3.4], [41, -1.2, 4.6], [43, 1.6, 3.2], [40.6, 4.0, 2.2], [31.0, 1.2, 1.6], [44.5, -3.5, 5.4], [33, -6.5, 5]].forEach(([x, z, h], i) => { const t = K.tree(h, i + 2); t.position.set(x, bank(x, z) - 0.05, z); scene.add(t); });
  const near = new THREE.Group(); [[-5, 12.6, 2.6], [2.8, 13.6, 3.1], [15.2, 13.2, 2.4], [24.5, 13.8, 3.2]].forEach(([x, z, h], i) => { const t = K.tree(h, i + 20); t.position.set(x, bank(x, z) - 0.1, z); near.add(t); });
  for (let i = 0; i < 26; i++) { const x = -8 + i * 1.7; near.add(K.box(0.13, 0.95, 0.13, K.paint('#3b2836'), { at: [x, 0.4 + bank(x, 11), 11] }), K.box(0.19, 0.09, 0.19, K.snowy(), { at: [x, 0.92 + bank(x, 11), 11], round: 0.04 })); if (i < 25) near.add(K.box(1.7, 0.08, 0.05, K.paint('#3b2836'), { at: [x + 0.85, 0.55 + bank(x + 0.85, 11), 11] })); } scene.add(near);
  // empty lots: pegs and string, before the houses arrive
  const lots = houses.map((_, i) => { const g = new THREE.Group(); const peg = K.paint('#e2b45c'); const c = [[-2.6, 1.6], [2.6, 1.6], [2.6, -1.6], [-2.6, -1.6]]; c.forEach(([x, z], k) => { g.add(K.box(0.1, 0.62, 0.1, peg, { at: [x, 0.35, z], round: 0.02 })); const [a, b] = c[(k + 1) % 4]; const len = Math.hypot(a - x, b - z); const s = K.box(len, 0.02, 0.02, K.paper('#ff8d78'), { at: [(x + a) / 2, 0.55, (z + b) / 2] }); s.rotation.y = -Math.atan2(b - z, a - x); g.add(s); }); g.position.set(i * GAP, 0, 0); g.visible = false; scene.add(g); return g; });
  // the drive-in screen, and the four strips that leave it
  const big = screen(pictures.trace, 23, { power: 1.2 }); big.position.set(12.3, 8.4, -4); scene.add(big); const spill = [-6, 6].map((x) => { const l = new THREE.PointLight(0xc9a4ff, 0, 26, 1.5); l.position.set(12.3 + x, 6.5, 0.5); scene.add(l); return l; });
  const ROWS = [1047, 1194, 1341, 1488]; const strips = ROWS.map((y) => { const s = screen(pictures.trace, 5.3, { crop: [325, y - 36, 1040, 72], power: 1.35 }); scene.add(s); s.visible = false; return s; });
  // people
  const maya = new THREE.Group(); const doll = K.maya(1.02); const bag = K.suitcase(); bag.scale.setScalar(0.62); bag.position.set(-0.52, 0, 0.05); maya.add(doll, bag); maya.visible = false; home.add(maya); const child = K.girl(0.74); child.visible = false; home.add(child);
  // fireflies: every night that makes it leaves its window and flies home
  const FLIES = 26 * 3 * 7; const flies = K.dust(Array.from({ length: FLIES }, () => ({ at: [0, -50, 0], size: 1, tint: '#ffc774', power: 1 })), { size: 0.075, power: 3.2, ring: 0.2 }); scene.add(flies);
  const snow = K.snowfall(2600, [-14, -0.5, -10], [62, 17, 30], { size: 0.032, power: 0.42 }); const lights = K.bokeh(150, [-30, 0.5, -48], [110, 9, 16], { size: 0.13, power: 1.5 }); scene.add(snow, lights); const puffs = K.dust(Array.from({ length: 4 * 90 }, () => ({ at: [0, -50, 0], size: 1, tint: '#cfd6f5', power: 1 })), { size: 0.2, power: 0.09, ring: 0 }); scene.add(puffs);
  const chimney = K.dust(Array.from({ length: 70 }, () => ({ at: [0, -50, 0], size: 1, tint: '#b9b4dd', power: 1 })), { size: 0.16, power: 0.05, ring: 0 }); scene.add(chimney); const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 900);
  const lampPower = 15; const homeward = new THREE.Vector3(); home.updateMatrixWorld(true); homeward.copy(home.localToWorld(K.V(0, 1.2, 1.7)));
  const api = { scene, camera, ...L, sky: L.sky, dome, houses, home, red, lamps: lamps.map((l) => [l.userData.light, 0.12]), posts: lamps, road, snow, lights, near, back, far, lots, big, spill, strips, maya, doll, bag, child, flies, puffs, chimney, bank, homeward, soft: [snow, lights, flies, puffs, chimney], clear: 0x0b0718, wind: 1, snowTime: null,
    /** 0 deep night, 1 dusk glow, 2 sunrise */
    mood(k) { const u = dome.userData; const n = Math.min(k, 1); const d = Math.max(0, k - 1); u.dawn.value = K.lerp(0.0, 0.62, n) + 0.38 * d; u.stars.value = 1 - d; u.power.value = K.lerp(0.42, 0.46, n) + 0.5 * d; u.moonPower.value = 1 - 0.85 * d; L.key.color.set(0xaebcff).lerp(new THREE.Color(0xffb27c), d); L.key.intensity = K.lerp(1.15, 0.95, n) + 3.4 * d; L.key.userData.from.set(K.lerp(-14, 62, d), K.lerp(36, 17, d), K.lerp(30, 20, d)); L.sky.color.set(0x7f86e0).lerp(new THREE.Color(0xc9a6d6), d); L.sky.intensity = 0.9 + 0.8 * d; scene.fog.color.set(0x2a1d4a).lerp(new THREE.Color(0xb27a86), d); far.material.uniforms.fogColor.value.set(0x140c2a).lerp(new THREE.Color(0x8a5a70), d); lamps.forEach((l) => { l.userData.light.intensity = lampPower * (1 - 0.75 * d); }); },
    lampsAt(k) { lamps.forEach((l) => { l.userData.light.intensity = lampPower * k; l.userData.bulb.color.set('#ffc27a').multiplyScalar(0.3 + 8.7 * k); }); },
    /** Paper houses unfold out of the ground. */
    rise(i, k) { const h = houses[i]; h.visible = k > 0.001; if (h.visible) h.scale.set(1 + 0.1 * Math.max(0, 1 - k) * Math.sin(Math.min(k, 1) * 3.1), Math.max(0.001, k), 1); },
    /** Snow thrown up when something lands: age in seconds. */
    puff(i, age, x, z = 1.8) { const p = puffs.geometry.attributes.position; const q = puffs.geometry.attributes.seed; const g = K.rng(i + 90); for (let k = 0; k < 90; k++) { const a = g() * 6.28; const v = 0.6 + g() * 2.2; const up = 0.5 + g() * 1.7; const j = i * 90 + k; const on = age > 0 && age < 1.7; const e = 1 - Math.exp(-age * 2.6); p.setXYZ(j, x + Math.cos(a) * (2.5 + v * e), on ? Math.max(0.02, up * e * 1.3 - 0.9 * age * age) + 0.05 : -50, z + Math.sin(a) * (0.7 + v * e)); q.setZ(j, on ? (0.5 + 2.2 * e) * (1 - age / 1.7) + 0.001 : 0.0001); } p.needsUpdate = q.needsUpdate = true; },
    /** Fly every lit window home. list: [{ house, k, at }] with take-off times. */
    trail(list, t, dur = 1.9) { const p = flies.geometry.attributes.position; const q = flies.geometry.attributes.seed; const v = new THREE.Vector3(); let j = 0; let landed = 0;
      for (const f of list) { const h = houses[f.house]; f.a ??= h.localToWorld(new THREE.Vector3(...h.userData.spots[f.spot])).add(new THREE.Vector3(0, 0, 0.4)); f.c ??= new THREE.CubicBezierCurve3(f.a, f.a.clone().add(new THREE.Vector3(1.5 + 2 * f.w, 1.2 + 2.5 * f.w, 3.0 + 2.5 * f.u)), homeward.clone().add(new THREE.Vector3(-9 + 3 * f.u, 5.5 + 3.5 * f.w, 3.2 + 1.5 * f.u)), homeward); const age = t - f.at; if (age > dur) landed++;
        for (let k = 0; k < 7; k++) { if (j >= FLIES) break; const s = (age - k * 0.035) / dur; const on = s > 0 && s < 1; if (on) { f.c.getPoint(s * s * (3 - 2 * s), v); p.setXYZ(j, v.x, v.y, v.z); q.setZ(j, (1 - k / 7) * Math.min(1, s * 8, (1 - s) * 10)); } else { p.setXYZ(j, 0, -50, 0); q.setZ(j, 0.0001); } j++; } }
      for (; j < FLIES; j++) { p.setXYZ(j, 0, -50, 0); q.setZ(j, 0.0001); } p.needsUpdate = q.needsUpdate = true; return landed; },
    live(t, i) { dome.userData.time.value = t; road.userData.settle(i); red.userData.sway(t, api.wind, 2); home.userData.breeze(t); const p = chimney.geometry.attributes.position; const q = chimney.geometry.attributes.seed; const c = home.localToWorld(home.userData.chimney.clone()); for (let k = 0; k < 70; k++) { const a = (k / 70 + t * 0.09) % 1; p.setXYZ(k, c.x + a * a * 2.6 + 0.25 * a * K.drift(t * 0.7 + a * 5, 3), c.y + a * 3.2, c.z + 0.3 * a * K.drift(t * 0.6 + a * 4, 7)); q.setZ(k, 0.5 + 3.2 * a); } p.needsUpdate = q.needsUpdate = true; } };
  houses.forEach((_, i) => api.rise(i, 1)); return api;
}
