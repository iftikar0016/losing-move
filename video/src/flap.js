// A split-flap board. Every letter is two real halves and a falling flap on a hinge.
import * as THREE from 'three';
import * as K from './kit.js';

const SET = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:_.-$/>';
const AT = new Map([...SET].map((c, i) => [c, i]));
const COLS = 8; const ROWS = Math.ceil(SET.length / COLS);
export const DROP = 0.085; // seconds for one flap to fall

function atlas() {
  const cw = 128; const ch = 196; const c = document.createElement('canvas'); c.width = cw * COLS; c.height = ch * ROWS; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = '600 150px Overpass';
  [...SET].forEach((s, i) => { const x = (i % COLS) * cw; const y = Math.floor(i / COLS) * ch; g.save(); g.beginPath(); g.rect(x + 2, y + 2, cw - 4, ch - 4); g.clip(); g.translate(x + cw / 2, y + 150); const w = g.measureText(s).width; g.scale(Math.min(1, 104 / Math.max(w, 1)), 1); g.fillText(s, 0, s === '_' ? -8 : 0); g.restore(); });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 16; t.colorSpace = THREE.NoColorSpace; return t;
}

function half(material, count, w, h, top) {
  const geo = new THREE.PlaneGeometry(w, h / 2); geo.translate(0, top ? h / 4 : -h / 4, 0);
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 2 + (top ? 0.5 : 0));
  geo.setAttribute('glyph', new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2)); geo.setAttribute('ink', new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3)); geo.setAttribute('ink2', new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3));
  const m = new THREE.InstancedMesh(geo, material, count); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; return m;
}

export class Board {
  /** rows: number of lines, cols: letters per line. w and h are the size of one letter. */
  constructor(rows, cols, { w = 0.3, h = 0.47, gapX = 0.035, gapY = 0.11, face = '#1a1424', glow = 0.18 } = {}) {
    Object.assign(this, { rows, cols, w, h, px: w + gapX, py: h + gapY }); const n = rows * cols; this.flips = Array.from({ length: n }, () => [{ at: -1e9, c: 0, ink: '#f6ead7' }]);
    const map = { value: atlas() }; const glowU = { value: glow }; this.glow = glowU;
    const make = (flap) => {
      const m = new THREE.MeshStandardMaterial({ color: face, roughness: 0.62, side: THREE.DoubleSide });
      m.onBeforeCompile = (s) => {
        s.uniforms.glyphs = map; s.uniforms.inkGlow = glowU;
        s.vertexShader = `attribute vec2 glyph; attribute vec3 ink, ink2; varying vec2 vG; varying vec3 vInk, vInk2; varying vec2 vU;\n${s.vertexShader}`.replace('#include <uv_vertex>', '#include <uv_vertex>\n vG = glyph; vInk = ink; vInk2 = ink2; vU = uv;');
        s.fragmentShader = `uniform sampler2D glyphs; uniform float inkGlow; varying vec2 vG; varying vec3 vInk, vInk2; varying vec2 vU;\n${s.fragmentShader}`
          .replace('#include <color_fragment>', `#include <color_fragment>
            vec2 q = vU; float id = vG.x; vec3 tintInk = vInk; ${flap ? 'if (!gl_FrontFacing) { id = vG.y; tintInk = vInk2; q.y = 1.0 - q.y; }' : ''}
            vec2 cell = vec2(mod(id, ${COLS}.0), floor(id / ${COLS}.0)); vec2 at = (vec2(cell.x + q.x, ${ROWS}.0 - 1.0 - cell.y + q.y)) / vec2(${COLS}.0, ${ROWS}.0);
            float a = texture2D(glyphs, at).r; float seam = smoothstep(0.0, 0.035, abs(q.y - 0.5)); diffuseColor.rgb *= 0.72 + 0.28 * seam; diffuseColor.rgb = mix(diffuseColor.rgb, tintInk, a * (0.75 + 0.25 * seam)); vec3 inkOut = tintInk * a * inkGlow;`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += inkOut;');
      };
      m.customProgramCacheKey = () => `flap${flap}`; return m;
    };
    this.top = half(make(false), n, w, h, true); this.bottom = half(make(false), n, w, h, false); this.flap = half(make(true), n, w, h, true);
    this.group = new THREE.Group(); const x = new THREE.Matrix4(); this.spot = [];
    const wells = new THREE.InstancedMesh(new THREE.BoxGeometry(w + gapX * 0.7, h + 0.045, 0.06), new THREE.MeshStandardMaterial({ color: '#0d0a14', roughness: 0.7 }), n); wells.receiveShadow = true;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; const p = [(c - (cols - 1) / 2) * this.px, ((rows - 1) / 2 - r) * this.py]; this.spot.push(p); x.makeTranslation(p[0], p[1], 0); this.top.setMatrixAt(i, x); this.bottom.setMatrixAt(i, x); wells.setMatrixAt(i, x.makeTranslation(p[0], p[1], -0.045)); }
    this.group.add(wells, this.top, this.bottom, this.flap);
  }

  /** Make a line read `text`, its last flaps landing at `at` (+ stagger per letter). */
  write(row, col, text, at, { ink = '#f6ead7', flips = 5, stagger = 0, spread = 0, seed = 1, pace = DROP } = {}) {
    const r = K.rng(seed * 977 + row * 131 + col); this.landings ??= [];
    [...text].forEach((ch, k) => {
      const i = row * this.cols + col + k; const land = at + stagger * k - spread * r(); const list = this.flips[i]; const last = list[list.length - 1]; const to = AT.get(ch) ?? 0; if (last.c === to && last.ink === ink && ch === ' ') return;
      for (let f = flips; f > 0; f--) list.push({ at: land - f * pace, c: 1 + Math.floor(r() * 36), ink: r() > 0.5 ? ink : last.ink }); list.push({ at: land, c: to, ink });
      this.landings.push({ at: land, i, last: true }); for (let f = flips; f > 0; f--) this.landings.push({ at: land - f * pace, i, last: false });
    });
  }

  blank(row, at, o = {}) { this.write(row, 0, ' '.repeat(this.cols), at, { flips: 3, ...o }); }

  update(t) {
    const c = (this.tmp ??= new THREE.Color()); const x = new THREE.Matrix4(); const T = this.top.geometry.attributes; const B = this.bottom.geometry.attributes; const F = this.flap.geometry.attributes;
    this.flips.forEach((list, i) => {
      let k = list.length - 1; while (k > 0 && list[k].at > t) k--; const now = list[k]; const next = list[k + 1]; const falling = next && t > next.at - DROP; const p = falling ? (t - next.at + DROP) / DROP : 0; const n = falling ? next : now;
      T.glyph.setXY(i, n.c, 0); c.set(n.ink); T.ink.setXYZ(i, c.r, c.g, c.b); B.glyph.setXY(i, now.c, 0); c.set(now.ink); B.ink.setXYZ(i, c.r, c.g, c.b); F.glyph.setXY(i, now.c, n.c); F.ink.setXYZ(i, c.r, c.g, c.b); c.set(n.ink); F.ink2.setXYZ(i, c.r, c.g, c.b);
      const [px, py] = this.spot[i]; x.makeRotationX(falling ? p * p * Math.PI * 0.998 : 0); x.setPosition(px, py, 0.006); if (!falling) x.scale(new THREE.Vector3(0, 0, 0)); this.flap.setMatrixAt(i, x);
    });
    [T, B, F].forEach((a) => { a.glyph.needsUpdate = a.ink.needsUpdate = a.ink2.needsUpdate = true; }); this.flap.instanceMatrix.needsUpdate = true;
  }
}
