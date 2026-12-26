// A small film camera for three.js.
//
// Every frame is the average of many exposures. Each one looks from a slightly different point on the
// lens, at a slightly different moment while the shutter is open, under light from a different part of
// the sky. Averaged, that gives true depth of field, motion blur, soft shadows and ambient occlusion.
import * as THREE from 'three';

const FULL = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const QUAD = new THREE.PlaneGeometry(2, 2);
const VERT = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const pass = (fragment, uniforms, extra = {}) => {
  const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: fragment, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(QUAD, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { scene, uniforms: material.uniforms };
};

/** Evenly spread points (the R2 sequence): far smoother than random ones for the same count. */
const r2 = (i, a) => (0.5 + (i + 1) * a) % 1;
const G = 1.32471795724474602596;
const spread = (i, k) => r2(i, G ** -(k + 1) % 1);

export class Stage {
  constructor(canvas, width, height) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.w = width;
    this.h = height;
    const rt = (w, h, type = THREE.HalfFloatType, depth = false) => new THREE.WebGLRenderTarget(w, h, { type, depthBuffer: depth, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.shot = rt(width, height, THREE.HalfFloatType, true);
    this.sum = rt(width, height, THREE.FloatType);
    this.levels = [];
    for (let i = 0, w = width >> 1, h = height >> 1; i < 7 && w > 8; i++, w >>= 1, h >>= 1) this.levels.push([rt(w, h), rt(w, h)]);

    this.add = pass('uniform sampler2D a; uniform float k; varying vec2 v; void main(){ gl_FragColor = vec4(min(texture2D(a, v).rgb, vec3(60.0)) * k, 1.0); }',
      { a: { value: this.shot.texture }, k: { value: 1 } },
      { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.down = pass(`uniform sampler2D a; uniform vec2 px; uniform float knee; varying vec2 v;
      vec3 s(vec2 o){ return texture2D(a, v + o * px).rgb; }
      void main(){
        vec3 c = s(vec2(0.0)) * 0.25 + (s(vec2(-1.0)) + s(vec2(1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0))) * 0.125
               + (s(vec2(-2.0,0.0)) + s(vec2(2.0,0.0)) + s(vec2(0.0,-2.0)) + s(vec2(0.0,2.0))) * 0.0625;
        if (knee > 0.0) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(knee * 0.5, knee * 2.0, l); }
        gl_FragColor = vec4(c, 1.0);
      }`, { a: { value: null }, px: { value: new THREE.Vector2() }, knee: { value: 0 } });
    this.up = pass(`uniform sampler2D a, b; uniform vec2 px; uniform float mixk; varying vec2 v;
      vec3 s(vec2 o){ return texture2D(a, v + o * px).rgb; }
      void main(){
        vec3 c = s(vec2(0.0)) * 4.0 + (s(vec2(1.0,0.0)) + s(vec2(-1.0,0.0)) + s(vec2(0.0,1.0)) + s(vec2(0.0,-1.0))) * 2.0
               + s(vec2(1.0)) + s(vec2(-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0));
        gl_FragColor = vec4(texture2D(b, v).rgb + c / 16.0 * mixk, 1.0);
      }`, { a: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, mixk: { value: 1 } });
    this.finish = pass(`uniform sampler2D a, glow; uniform float exposure, bloom, vignette, grain, time, fade, saturation, contrast, split; uniform vec3 lift, gain; uniform vec2 res; varying vec2 v;
      // a filmic curve that keeps warm lights warm instead of clipping them to white
      vec3 curve(vec3 x){
        const mat3 A = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
        const mat3 B = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
        x = A * max(x, vec3(1e-10)); x = clamp((log2(x) + 12.47393) / 16.5, 0.0, 1.0);
        vec3 x2 = x * x, x4 = x2 * x2;
        x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
        x = pow(max(x, 0.0), vec3(1.12)); return clamp(B * x, 0.0, 1.0);
      }
      float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){
        vec2 c = v - 0.5; float r2 = dot(c, c);
        vec2 ca = c * r2 * 0.006;
        vec3 x = vec3(texture2D(a, v + ca).r, texture2D(a, v).g, texture2D(a, v - ca).b);
        x += texture2D(glow, v).rgb * bloom;
        x *= exposure * (1.0 - vignette * smoothstep(0.08, 0.72, r2 * 1.6));
        x = curve(x);
        float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
        x = mix(vec3(l), x, saturation);
        x = mix(x, x * x * (3.0 - 2.0 * x), contrast);
        x += (vec3(-0.012, -0.004, 0.022) * (1.0 - l) + vec3(0.022, 0.006, -0.018) * l) * split;
        x = x * gain + lift * (1.0 - x);
        float n = hash(gl_FragCoord.xy + fract(time * 7.13) * 911.0) + hash(gl_FragCoord.yx + fract(time * 3.71) * 577.0) - 1.0;
        x += n * grain * (0.35 + 0.65 * (1.0 - l));
        gl_FragColor = vec4(clamp(x, 0.0, 1.0) * fade, 1.0);
      }`, {
      a: { value: this.sum.texture }, glow: { value: null }, exposure: { value: 1 }, bloom: { value: 0.12 }, vignette: { value: 0.55 }, grain: { value: 0.028 }, time: { value: 0 },
      fade: { value: 1 }, saturation: { value: 1.12 }, contrast: { value: 0.35 }, split: { value: 1 }, lift: { value: new THREE.Color(0, 0, 0) }, gain: { value: new THREE.Color(1, 1, 1) }, res: { value: new THREE.Vector2(width, height) },
    });
  }

  quad(p, target) { this.renderer.setRenderTarget(target); this.renderer.render(p.scene, FULL); }

  /**
   * view: { scene, camera, update(t), sky?, key?, lens: { radius, focus }, look: {...} }
   *   sky  a directional light moved around the dome, one position per exposure
   *   key  a directional light with a little size, for soft-edged shadows
   */
  expose(view, t, { samples = 32, shutter = 0.5, fps = 24, weight = 1, keep = false } = {}) {
    const { renderer, w, h } = this;
    if (!keep) { renderer.setRenderTarget(this.sum); renderer.setClearColor(0x000000, 0); renderer.clear(); }
    this.add.uniforms.k.value = weight / samples;
    renderer.autoClear = true;
    const right = new THREE.Vector3(); const up = new THREE.Vector3(); const back = new THREE.Vector3();
    for (let i = 0; i < samples; i++) {
      view.update(t + (shutter / fps) * ((i + 0.5) / samples - 0.5), i);
      const { camera } = view;
      const lens = view.lens ?? { radius: 0, focus: 10 };
      const a = 2 * Math.PI * spread(i, 0); const r = Math.sqrt(spread(i, 1)) * lens.radius;
      const ox = Math.cos(a) * r; const oy = Math.sin(a) * r;
      camera.aspect = w / h;
      camera.clearViewOffset(); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
      camera.matrixWorld.extractBasis(right, up, back);
      for (const d of view.soft ?? []) { // snow and far lights are blurred by formula, from the centre of the lens
        const u = d.userData.lens; u.stillView.value.copy(camera.matrixWorldInverse); u.stillProj.value.copy(camera.projectionMatrix);
        u.lensR.value = lens.radius; u.focus.value = lens.focus; u.resY.value = h; u.time.value = t + (shutter / fps) * ((i + 0.5) / samples - 0.5);
      }
      const home = camera.position.clone();
      camera.position.addScaledVector(right, ox).addScaledVector(up, oy);
      camera.updateMatrixWorld(true);
      const e = camera.projectionMatrix.elements;
      e[8] += -e[0] * ox / lens.focus + ((spread(i, 2) - 0.5) * 2) / w;
      e[9] += -e[5] * oy / lens.focus + ((spread(i, 3) - 0.5) * 2) / h;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      if (view.sky) {
        const p = 2 * Math.PI * spread(i, 4); const z = Math.sqrt(1 - 0.94 * spread(i, 5)); const s = Math.sqrt(1 - z * z);
        const c = view.sky.target.position; const d = view.sky.userData.distance ?? 60;
        view.sky.position.set(c.x + Math.cos(p) * s * d, c.y + z * d, c.z + Math.sin(p) * s * d);
      }
      if (view.key) {
        const k = view.key.userData; const p = 2 * Math.PI * spread(i, 6); const s = Math.sqrt(spread(i, 7)) * (k.size ?? 1.5);
        view.key.position.copy(k.from).add(new THREE.Vector3(Math.cos(p) * s, Math.sin(p) * s * 0.6, Math.sin(p) * s));
      }
      for (const [l, size] of view.lamps ?? []) { // real lamps have a size, so their shadows are soft
        const at = (l.userData.home ??= l.position.clone()); const p = 2 * Math.PI * spread(i, 8); const z = 2 * spread(i, 9) - 1; const s = Math.sqrt(1 - z * z);
        l.position.set(at.x + Math.cos(p) * s * size, at.y + z * size, at.z + Math.sin(p) * s * size);
      }
      renderer.setRenderTarget(this.shot); renderer.setClearColor(view.clear ?? 0x05030a, 1); renderer.clear();
      renderer.render(view.scene, camera);
      camera.position.copy(home);
      renderer.autoClear = false; this.quad(this.add, this.sum); renderer.autoClear = true;
    }
  }

  develop(look = {}, t = 0) {
    const { down, up, finish, levels } = this;
    let from = this.sum; let fw = this.w; let fh = this.h;
    levels.forEach(([a], i) => { down.uniforms.a.value = from.texture; down.uniforms.px.value.set(1 / fw, 1 / fh); down.uniforms.knee.value = i === 0 ? (look.knee ?? 0.9) : 0; this.quad(down, a); from = a; fw = a.width; fh = a.height; });
    for (let i = levels.length - 2; i >= 0; i--) {
      up.uniforms.a.value = (i === levels.length - 2 ? levels[i + 1][0] : levels[i + 1][1]).texture; up.uniforms.b.value = levels[i][0].texture;
      up.uniforms.px.value.set(1 / levels[i + 1][0].width, 1 / levels[i + 1][0].height); up.uniforms.mixk.value = look.spread ?? 0.95; this.quad(up, levels[i][1]);
    }
    const u = finish.uniforms; u.glow.value = levels[0][1].texture; u.time.value = t;
    for (const [k, d] of Object.entries({ exposure: 1, bloom: 0.12, vignette: 0.55, grain: 0.028, fade: 1, saturation: 1.12, contrast: 0.35, split: 1 })) u[k].value = look[k] ?? d;
    u.lift.value.set(look.lift ?? 0x000000); u.gain.value.set(look.gain ?? 0xffffff);
    this.quad(finish, null);
  }
}
