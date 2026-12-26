// The proof. Three houses hold 120 nights, one window each. The wide house holds 80 replays of one moment.
import * as THREE from 'three';
import * as K from '../kit.js';
import { ice } from '../ice.js';

export function nights() {
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x5a3f6e, 0.0085); const dome = K.sky({ dawn: 0.85, side: -0.55, power: 0.62, stars: 0.6, moonPower: 0 }); scene.add(dome);
  const L = K.lights(scene, { at: [4, 3, 0], reach: 26, dome: 1.25, domeColor: 0xa494e0, key: 2.2, keyColor: 0xffb58a, from: [44, 22, 18], fill: 0.25 });
  const houses = [0, 1, 2].map((i) => { const h = K.house([1, 0, 4][i]); h.position.set((i - 1) * 6.6, 0, [0.4, 0, 0.6][i]); h.rotation.y = [0.12, 0, -0.12][i]; scene.add(h); return h; });
  const wide = K.house(0, { cols: 10 }); wide.visible = false; scene.add(wide);
  const bank = (x, z) => K.bumps(x, z) * 0.9 - 0.12 * K.step(3.4, 4.2, z) * K.step(10, 9.2, z) + (z > 9.6 ? 0.5 * K.step(9.6, 11.5, z) : 0); scene.add(K.ground(100, 46, bank, { x: 4, z: 2, seg: 240, segZ: 120 })); const road = ice(74, 7.2, { strength: 0.9, base: '#1f1636', frost: '#6a5488' }); road.position.set(4, 0.03, 6.7); scene.add(road);
  for (let i = 0; i < 6; i++) scene.add(K.mesh(new THREE.SphereGeometry(1, 40, 20), K.snowy({ color: '#8c7aa8' }), { at: [-60 + i * 26, -9, -58 - (i % 2) * 14], size: [30, 17 + (i % 3) * 4, 14], cast: false }));
  const r = K.rng(5); for (let i = 0; i < 26; i++) { const x = -34 + i * 3 + r() * 1.6; const z = -9 - r() * 12; const t = K.tree(3 + r() * 3.4, i); t.position.set(x, 0, z); scene.add(t); } [[-11.6, 2.4, 3.4], [12.2, 2.0, 3.8], [14.2, 0.2, 5]].forEach(([x, z, h], i) => { const t = K.tree(h, i + 60); t.position.set(x, 0, z); scene.add(t); });
  const posts = [-10.4, -3.3, 3.3, 10.4].map((x) => { const l = K.lamp(3.2); l.position.set(x, 0.05, 3.2); l.userData.light.intensity = 7; scene.add(l); return l; }); const snow = K.snowfall(1500, [-20, -0.5, -10], [44, 17, 32], { size: 0.03, power: 0.5 }); const lights = K.bokeh(110, [-50, 0.5, -50], [110, 9, 16], { size: 0.13, power: 1.8 }); scene.add(snow, lights);
  // 73 of 120 nights got home before the fix, and 103 of 120 new nights after it
  const order = K.shuffled(120, 404); const seat = order.map((n) => [Math.floor(n / 40), n % 40]); const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 900);
  return { scene, camera, ...L, sky: L.sky, dome, houses, wide, road, snow, lights, posts, soft: [snow, lights], lamps: posts.map((l) => [l.userData.light, 0.12]), clear: 0x0b0718,
    /** 0 night, 1 first light */
    mood(k) { const u = dome.userData; u.dawn.value = K.lerp(0.45, 0.9, k); u.power.value = K.lerp(0.4, 0.62, k); u.stars.value = K.lerp(1, 0.5, k); L.sky.intensity = K.lerp(0.9, 1.25, k); L.sky.color.set(0x7f86e0).lerp(new THREE.Color(0xa494e0), k); L.key.color.set(0xaebcff).lerp(new THREE.Color(0xffb58a), k); L.key.intensity = K.lerp(1.1, 2.2, k); L.key.userData.from.set(K.lerp(-20, 44, k), 26, 22); scene.fog.color.set(0x2a1d4a).lerp(new THREE.Color(0x5a3f6e), k); },
    /** amount(k) for the k-th night, 0..119 */
    light(amount) { const sum = [0, 0, 0]; seat.forEach(([h, w], k) => { const a = K.clamp(amount(k)); houses[h].userData.windows.set(w, a); sum[h] += a; }); houses.forEach((h, i) => h.userData.spill.forEach((l) => { l.intensity = (sum[i] / 40) * 20; })); return sum[0] + sum[1] + sum[2]; },
    live(t, i) { dome.userData.time.value = t; road.userData.settle(i); } };
}
