// The storm airport: a wall of glass, a split-flap board, and one small traveller.
import * as THREE from 'three';
import * as K from '../kit.js';
import { ice } from '../ice.js';
import { Board } from '../flap.js';
import { plane } from '../fly.js';

export function airport() {
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x1c1636, 0.016); const iron = K.paint('#2b2140', { rough: 0.5 }); const wall = K.paper('#4a3f6e', { bump: 0.7 });
  const dome = K.sky({ power: 0.34, stars: 0, moonPower: 0 }); dome.userData.low.value.set('#4b4a86'); dome.userData.mid.value.set('#27244e'); dome.userData.top.value.set('#12102a'); scene.add(dome);
  const floor = ice(60, 40, { strength: 0.62, base: '#1a1430', frost: '#4a4270' }); floor.position.set(0, 0.0, 4); scene.add(floor); const under = K.mesh(new THREE.PlaneGeometry(80, 60), K.paper('#2a2246'), { turn: [-Math.PI / 2, 0, 0], at: [0, -0.02, 0], cast: false }); scene.add(under);
  // glass wall: mullions, sills, an arch of beams
  const Z = -9; for (let i = -7; i <= 7; i++) scene.add(K.box(0.16, 11, 0.32, iron, { at: [i * 2.3, 5.5, Z], round: 0.03 })); [0.55, 3.6, 6.8, 10.2].forEach((y) => scene.add(K.box(36, 0.13, 0.26, iron, { at: [0, y, Z], round: 0.03 }))); scene.add(K.box(36, 0.6, 0.9, wall, { at: [0, 0.3, Z + 0.25] }), K.box(36, 1.2, 1.2, wall, { at: [0, 11.2, Z] }));
  for (let i = -2; i <= 2; i++) scene.add(K.box(0.3, 0.42, 20, iron, { at: [i * 6.2, 10.4, 0] }));
  [-1, 1].forEach((s) => scene.add(K.box(0.6, 12, 22, wall, { at: [s * 16.5, 6, 0] })));
  // snow on the sills outside, the apron, a grounded plane
  scene.add(K.mesh(new THREE.PlaneGeometry(160, 90), K.snowy({ color: '#8f97c8' }), { turn: [-Math.PI / 2, 0, 0], at: [0, -0.6, Z - 45], cast: false }));
  const parked = plane({ trim: '#4d7ea8', name: '' }); parked.position.set(-8.6, 1.25, Z - 9); parked.rotation.y = 0.5; parked.scale.setScalar(1.5); scene.add(parked); const other = plane({ trim: '#ff6f57', name: '' }); other.position.set(10.5, 1.1, Z - 15); other.rotation.y = 2.5; other.scale.setScalar(1.4); scene.add(other);
  parked.userData.live(0); const blink = parked.userData.beacon[0]; blink.userData.keep = true; const glows = [parked, other].map((p) => K.lampsToPoints(p)); scene.add(...glows);
  const lights = K.bokeh(90, [-46, -0.3, Z - 60], [92, 7, 42], { size: 0.16, power: 3.0, colours: ['#ffb35c', '#ffd08a', '#9fc3ff', '#ff6a55', '#7dffb0', '#ffb35c'] }); const storm = K.snowfall(2600, [-26, -1, Z - 26], [52, 14, 25], { size: 0.045, power: 0.5, fall: 3.2, gust: 9, spin: 2 }); scene.add(lights, storm);
  // the board
  const rig = new THREE.Group(); rig.position.set(0, 5.35, -6.2); scene.add(rig); const board = new Board(8, 41); rig.add(board.group); const BW = 41 * board.px + 0.5; const BH = 8 * board.py + 0.42;
  const head = new Board(1, 11, { w: 0.56, h: 0.82, gapX: 0.05, gapY: 0.1, glow: 0.3 }); head.group.position.set(0, BH / 2 + 0.78, 0.02); rig.add(head.group);
  rig.add(K.box(BW + 0.35, BH + 0.3, 0.5, iron, { at: [0, 0, -0.34], round: 0.08 })); [1, -1].forEach((s) => { rig.add(K.box(BW + 0.35, 0.14, 0.3, iron, { at: [0, s * (BH / 2 + 0.08), 0.0], round: 0.04 }), K.box(0.14, BH + 0.3, 0.3, iron, { at: [s * (BW / 2 + 0.1), 0, 0], round: 0.04 }), K.mesh(new THREE.CylinderGeometry(0.035, 0.035, 4, 8), iron, { at: [s * 5, BH / 2 + 3, -0.3] })); }); rig.add(K.box(11 * head.px + 0.5, 1.15, 0.42, iron, { at: [0, BH / 2 + 0.78, -0.3], round: 0.08 }));
  const wash = [-4.4, 0, 4.4].map((x) => { const l = new THREE.SpotLight(0xffe3bd, 130, 12, 0.85, 0.9, 1.7); l.position.set(x, 9.6, -1.6); l.target.position.set(x * 0.95, 5.2, -6.2); scene.add(l, l.target); return l; });
  // seats and sleepers
  const seat = (c) => K.group(K.box(0.86, 0.09, 0.74, K.paint(c), { at: [0, 0.52, 0], round: 0.04 }), K.box(0.86, 0.72, 0.09, K.paint(c), { at: [0, 0.92, -0.36], turn: [-0.13, 0, 0], round: 0.04 }), K.box(0.06, 0.5, 0.5, iron, { at: [0, 0.25, 0] })); [[-9.6, 1.4, 0.35], [8.2, 0.4, -0.3]].forEach(([x, z, a], j) => { const row = new THREE.Group(); for (let i = 0; i < 5; i++) { const q = seat(j ? '#7c5a86' : '#5a6a96'); q.position.x = (i - 2) * 0.96; row.add(q); } row.position.set(x, 0, z); row.rotation.y = a; scene.add(row); });
  const crowd = [['#5d7089', '#d8a583', '#3a2a30', -10.4, 1.65, 0.35, 0.18], ['#7d5b52', '#b9805d', '#231a20', -8.6, 1.0, 0.35, -0.12], ['#6b7a5c', '#e0b08f', '#6d4a3a', 7.2, 0.3, -0.3, 0.15], ['#80607f', '#8f5f45', '#1f181d', 9.2, 0.95, -0.3, -0.2]].map(([coat, skin, hair, x, z, a, lean]) => { const d = K.doll({ height: 1.35, coat, skin, hair }); d.position.set(x, 0.56, z); d.rotation.set(0, a, lean * 0.6); d.userData.head.rotation.z = lean * 1.6; d.userData.head.rotation.x = 0.25; scene.add(d); return d; });
  // Maya, her suitcase, and the phone that lights her face
  const who = new THREE.Group(); const maya = K.maya(1.5); const bag = K.suitcase(); bag.position.set(-0.78, 0, 0.1); bag.rotation.y = 0.22; const phone = new THREE.Group(); phone.add(K.box(0.2, 0.36, 0.025, K.paint('#17121f', { rough: 0.2, coat: 1 }), { round: 0.02 })); const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.175, 0.325), K.glowing('#ffe9c4', 1.7)); screen.position.z = 0.0135; phone.add(screen); phone.position.set(0.2, 0.93, 0.66); phone.rotation.set(0.32, Math.PI + 0.2, 0); phone.scale.setScalar(0.92); const glow = new THREE.PointLight(0xffdcb0, 0, 3.2, 1.8); glow.position.set(0.12, 1.06, 0.6); who.add(maya, bag, phone, glow); who.position.set(1.7, 0, 2.6); who.rotation.y = Math.PI; scene.add(who);
  const L = K.lights(scene, { at: [0, 3, -1], reach: 17, dome: 0.5, domeColor: 0x7a78d0, key: 2.1, keyColor: 0xa8b6ff, from: [-13, 13, -28], soft: 2, fill: 0.16, fillColor: 0x5a4c94 }); const warm = [[-9, 4.6, 3], [8.5, 4.6, 2]].map((p) => { const l = new THREE.PointLight(0xffb06a, 16, 11, 1.7); l.position.set(...p); scene.add(l); const shade = K.group(K.mesh(new THREE.ConeGeometry(0.62, 0.42, 32, 1, true), K.paint('#e2b45c', { rough: 0.6 }), { at: [0, 0.3, 0] }), K.mesh(new THREE.SphereGeometry(0.17, 20, 14), K.glowing('#ffd193', 7), { at: [0, 0.1, 0], cast: false }), K.mesh(new THREE.CylinderGeometry(0.012, 0.012, 6, 6), iron, { at: [0, 3.4, 0] })); shade.position.set(p[0], p[1] + 0.3, p[2]); scene.add(shade); return l; });
  const flash = new THREE.PointLight(0xff5c48, 0, 24, 1.4); flash.position.set(0, 5.2, -2.6); scene.add(flash); const front = new THREE.PointLight(0xc9c2ff, 0, 9, 1.8); scene.add(front);
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.05, 900);
  // what the board says, and when
  const say = (r, a, b, c, d, at, o) => board.write(r, 0, `${a.padEnd(6)}${b.padEnd(14)}${c.padEnd(12)}` + d.padEnd(9), at, o); const FLIGHTS = [['20:45', 'NORTHBIRD 604', 'PORT ELLERY'], ['21:10', 'KESTREL 86', 'LOW HARBOUR'], ['21:25', 'SOLVANE 17', 'TARN HEAD'], ['21:40', 'NORTHBIRD 606', 'PORT ELLERY'], ['22:00', 'MERROW 31', 'STONEFERRY'], ['22:15', 'KESTREL 87', 'MERROW BAY'], ['22:40', 'SOLVANE 19', 'HOLLOW ISLE'], ['23:05', 'NORTHBIRD 608', 'PORT ELLERY']];
  FLIGHTS.forEach((f, r) => say(r, ...f, 'ON TIME', -5, { flips: 0 })); head.write(0, 0, 'DEPARTURES ', -5, { flips: 0 });
  return { scene, camera, ...L, sky: L.sky, dome, board, head, rig, who, maya, bag, phone, screen, glow, floor, storm, lights, wash, warm, flash, front, crowd, parked, FLIGHTS, soft: [lights, storm, ...glows], lamps: [...wash.map((l) => [l, 0.3]), ...warm.map((l) => [l, 0.35])], clear: 0x0b0718,
    live(t, i) { board.update(t); head.update(t); floor.userData.settle(i); parked.userData.beacon[0].scale.setScalar(0.4 + 2.2 * Math.max(0, Math.sin(t * 5)) ** 8); } };
}
