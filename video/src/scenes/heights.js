// Above the clouds.
import * as THREE from 'three';
import * as K from '../kit.js';
import { cotton, plane } from '../fly.js';

export function heights() {
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x3a2c63, 0.0085); const dome = K.sky({ dawn: 0, power: 0.5, side: 0.15, moon: [0.35, 0.3, -0.88] }); scene.add(dome);
  const north = plane({ body: '#e8ecf5', trim: '#4d7ea8', name: 'NORTHBIRD 610' }); const kestrel = plane({ body: '#f9ecd8', trim: '#ff6f57', name: 'KESTREL 88' }); scene.add(north, kestrel);
  const kinds = [1, 2, 3, 4, 5].map((s) => cotton(s, { lumps: 13 + s, spread: [2.4 + s * 0.3, 0.4 + 0.15 * (s % 3), 1.3] })); const r = K.rng(21); const tufts = []; const field = new THREE.Group(); scene.add(field);
  for (let i = 0; i < 64; i++) { const c = kinds[i % 5].clone(); const far = i / 64; const z = 7 - far * 74; const x = (r() - 0.5) * (70 + far * 90); const s = 1.0 + r() * 1.1 + far * 1.7; c.position.set(x, -3.5 - r() * 1.4 - far * 1.4 - (z > 2 ? 0.9 : 0), z); c.rotation.y = r() * 6.3; c.scale.set(s, s * (0.75 + r() * 0.5), s); field.add(c); tufts.push({ c, x, w: 70 + far * 90 }); }
  const bed = K.ground(420, 260, (x, z) => 1.4 * Math.sin(x * 0.11 + 1) * Math.sin(z * 0.13) + 0.7 * Math.sin(x * 0.27 + z * 0.19), { z: -70, seg: 150, material: new THREE.MeshStandardMaterial({ color: '#c9cdee', roughness: 1 }) }); bed.position.y = -6.4; bed.castShadow = false; scene.add(bed);
  const L = K.lights(scene, { at: [0, -2, -8], reach: 30, dome: 1.0, domeColor: 0x7d86e0, key: 2.6, keyColor: 0xbfcaff, from: [26, 20, -34], soft: 4, fill: 0.2 }); const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 900); const flakes = K.snowfall(260, [-10, -4, -10], [20, 9, 18], { size: 0.016, power: 0.35, fall: 0.4, gust: -14, spin: 1 }); scene.add(flakes);
  const api = { scene, camera, ...L, sky: L.sky, dome, north, kestrel, field, tufts, flakes, soft: [flakes], clear: 0x0b0718, speed: 9,
    mood(k) { const u = dome.userData; u.dawn.value = k; u.stars.value = 1 - k; u.moonPower.value = 1 - 0.8 * k; u.power.value = K.lerp(0.5, 0.95, k); L.key.color.set(0xbfcaff).lerp(new THREE.Color(0xffa869), k); L.key.intensity = K.lerp(2.6, 6.4, k); L.key.userData.from.set(K.lerp(26, 48, k), K.lerp(20, 10, k), K.lerp(-34, -26, k)); L.sky.color.set(0x7d86e0).lerp(new THREE.Color(0xb59ad8), k); L.sky.intensity = K.lerp(1, 1.5, k); scene.fog.color.set(0x3a2c63).lerp(new THREE.Color(0xc98a86), k); flakes.visible = k < 0.5; },
    live(t) { dome.userData.time.value = t; north.userData.live(t); kestrel.userData.live(t); for (const { c, x, w } of tufts) c.position.x = ((((x - t * api.speed) + w / 2) % w) + w) % w - w / 2; } };
  return api;
}
