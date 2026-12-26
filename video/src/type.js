// Everything written on the picture: captions, numbers, the cursor, letterbox bars. Drawn from the clock alone.
import * as K from './kit.js';
const root = document.getElementById('type'); const css = document.createElement('style');
css.textContent = `
.bar{position:absolute;left:0;right:0;background:#000}
.t{position:absolute;white-space:nowrap;will-change:auto}
.cap{position:absolute;left:0;right:0;text-align:center;font:600 34px/1.32 Overpass;letter-spacing:.002em;color:#fffaf0;text-shadow:0 0 14px #0b0718cc,0 2px 5px #0b0718}
.num{font:800 120px/1 Overpass;letter-spacing:-.03em;font-variant-numeric:tabular-nums;text-shadow:0 4px 40px #140c2a99}
.num small{font:400 .4em/1 Overpass;letter-spacing:0;margin-left:.28em;color:#e9ddf0}
.lab{font:400 30px/1.35 Overpass;color:#e6d8ee;text-shadow:0 2px 18px #140c2acc}
.mono{font:400 26px/1.5 "Overpass Mono";color:#efe4f4;white-space:pre}
.term{position:absolute;padding:26px 34px 28px;border-radius:14px;background:#120b1cf2;box-shadow:0 24px 90px #05030a99,inset 0 0 0 1.5px #ffffff1a}
.tag{position:absolute;padding:9px 20px 6px;border-radius:6px;background:#ff7a62;color:#2a0d08;font:800 30px/1.3 Overpass;white-space:nowrap}
.title{font:900 176px/1 Overpass;letter-spacing:-.035em;color:#fff7ea;text-shadow:0 6px 60px #5a274599}`;
document.head.append(css);
const kept = new Map(); let used;
/** One piece of type, reused from frame to frame. style values are strings; o is opacity. */
export function put(id, cls, html, x, y, { o = 1, style = '', center = false, right = false, dx = 0, dy = 0, scale = 1 } = {}) {
  used.add(id); let e = kept.get(id); if (!e) { e = document.createElement('div'); e.className = cls; root.append(e); kept.set(id, e); } if (e._h !== html) { e.innerHTML = html; e._h = html; } e._c !== cls && (e.className = e._c = cls);
  e.style.cssText = `left:${x}px;top:${y}px;opacity:${K.clamp(o).toFixed(4)};transform:translate(${center ? '-50%' : right ? '-100%' : '0'},0) translate(${dx.toFixed(3)}px,${dy.toFixed(3)}px) scale(${scale.toFixed(5)});${style}`; return e;
}
export const get = (id) => kept.get(id);
export function begin() { used = new Set(); }
export function end() { for (const [id, e] of kept) if (!used.has(id)) { e.remove(); kept.delete(id); } }
/** Rise and fade: in over `a` seconds from `from`, out over `b` before `to`. */
export const fade = (t, from, to, a = 0.5, b = 0.45) => Math.min(K.step(from, from + a, t), 1 - K.step(to - b, to, t));
/** Letters that settle one after another. */
export function letters(id, cls, text, x, y, t, from, to, o = {}) {
  const n = [...text].length; const html = [...text].map((c, i) => { const k = K.out(from + i * (o.each ?? 0.035), from + i * (o.each ?? 0.035) + (o.dur ?? 0.8), t, 4); const out = 1 - K.step(to - 0.5 + i * 0.008, to + i * 0.008, t); return `<span style="display:inline-block;opacity:${(k * out).toFixed(3)};transform:translateY(${((1 - k) * (o.rise ?? 46)).toFixed(2)}px);filter:blur(${((1 - k) * 9).toFixed(2)}px);text-shadow:none">${c === ' ' ? '&nbsp;' : c}</span>`; }).join(''); return put(id, cls, html, x, y, { ...o, o: 1, style: `filter:drop-shadow(0 5px 22px #1c1030a6);${o.style ?? ''}` });
}
/** Typed text with a block cursor. */
export const typed = (text, t, from, to) => { const n = Math.round(text.length * K.clamp((t - from) / (to - from))); return `${text.slice(0, n).replace(/</g, '&lt;')}${t < to + 0.35 || Math.floor(t * 1.8) % 2 ? '<span style="background:#ffe3a8;color:transparent">&nbsp;</span>' : ''}`; };
export function bars(h) { put('bar1', 'bar', '', 0, 0, { style: `height:${h}px` }); put('bar2', 'bar', '', 0, 1080 - h, { style: `height:${h}px` }); }
/** World point to picture pixels. */
export function project(v, camera) { const p = v.clone().project(camera); return [(p.x * 0.5 + 0.5) * 1920, (0.5 - p.y * 0.5) * 1080, p.z < 1]; }
export const arrow = `<svg width="44" height="60" viewBox="0 0 22 30"><path d="M2 1v22l5.6-4.8L11.300 27l4-1.700-3.700-8.500H19z" fill="#fff" stroke="#1a1024" stroke-width="1.600" stroke-linejoin="round"/></svg>`;
