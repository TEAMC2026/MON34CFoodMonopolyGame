// V3.0 特效工具：補間動畫、粒子系統、浮動文字與圖示
import * as THREE from "three";
import { FONT } from "./textures.js";

// 時間來源（測試時可放慢，方便截圖檢查動畫中間的畫面）
export const timing = { scale: 1, _s: 1, _o: 0 };
export const nowSec = () => {
  const p = performance.now() / 1000;
  // 改變速度時保持時間連續（不會倒退或跳躍）
  if (timing.scale !== timing._s) { timing._o += p * (timing._s - timing.scale); timing._s = timing.scale; }
  return p * timing.scale + timing._o;
};

// ------------------------------------------------------------------ 緩動函數
export const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  in: (t) => t * t * t,
  back: (t) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  bounce: (t) => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
};

/**
 * 補間動畫管理：每個補間都可以被「跳過動畫」立即完成（onUpdate(1) + onDone）
 */
export class Tweens {
  constructor() { this.list = []; }

  add({ dur, delay = 0, update, done, easing = ease.linear }) {
    const tw = { t0: nowSec() + delay, dur: Math.max(0.001, dur), update, done, easing, finished: false };
    let resolve;
    tw.promise = new Promise((r) => { resolve = r; });
    tw.resolve = resolve;
    this.list.push(tw);
    return tw;
  }

  get active() { return this.list.length > 0; }

  step(now) {
    if (!this.list.length) return;
    const snapshot = this.list;
    this.list = [];
    const keep = [];
    for (const tw of snapshot) {
      if (tw.finished) continue;
      const raw = (now - tw.t0) / tw.dur;
      if (raw < 0) { keep.push(tw); continue; }
      const t = Math.min(1, raw);
      if (tw.update) tw.update(tw.easing(t), t);
      if (t >= 1) this.finish(tw, false);
      else keep.push(tw);
    }
    // 執行期間新加入的補間放在後面
    this.list = keep.concat(this.list);
  }

  finish(tw, applyFinal = true) {
    if (tw.finished) return;
    tw.finished = true;
    if (applyFinal && tw.update) tw.update(1, 1);
    if (tw.done) tw.done();
    tw.resolve();
  }

  /** 全部立即完成 */
  finishAll() {
    // 完成時可能又加入新的補間（例如連續動作），重複處理直到清空
    for (let guard = 0; guard < 10 && this.list.length; guard++) {
      const list = this.list;
      this.list = [];
      for (const tw of list) this.finish(tw, true);
    }
  }
}

// ------------------------------------------------------------------ 粒子貼圖
const texCache = new Map();
function canvasTex(key, size, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

export const particleTex = {
  soft: () => canvasTex("p-soft", 64, (g, s) => {
    const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.4, "rgba(255,255,255,0.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, s, s);
  }),
  star: () => canvasTex("p-star", 64, (g, s) => {
    g.translate(s / 2, s / 2);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.25, "rgba(255,255,255,0.6)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2, r = i % 2 ? s * 0.12 : s * 0.48;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.fill();
  }),
  square: () => canvasTex("p-square", 32, (g, s) => {
    g.fillStyle = "#fff";
    g.fillRect(s * 0.2, s * 0.3, s * 0.6, s * 0.4);
  }),
  leaf: () => canvasTex("p-leaf", 32, (g, s) => {
    g.fillStyle = "#fff";
    g.beginPath();
    g.ellipse(s / 2, s / 2, s * 0.42, s * 0.2, 0.6, 0, Math.PI * 2);
    g.fill();
  }),
};

// ------------------------------------------------------------------ 粒子系統（一個 Points = 一次繪製）
const VERT = `
attribute float size;
attribute float alpha;
attribute vec3 pcolor;
varying float vAlpha;
varying vec3 vColor;
uniform float scale;
uniform float maxPx;
void main() {
  vAlpha = alpha;
  vColor = pcolor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // 太靠近鏡頭的粒子限制大小，避免特寫時變成一大片白霧
  gl_PointSize = min(size * scale / max(0.1, -mv.z), maxPx);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = `
uniform sampler2D map;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 c = texture2D(map, gl_PointCoord);
  if (c.a * vAlpha < 0.01) discard;
  gl_FragColor = vec4(vColor * c.rgb, c.a * vAlpha);
}`;

export class Particles {
  /**
   * @param {number} capacity 最大粒子數
   * @param {THREE.Texture} map
   * @param {object} opts {additive, gravity, drag, depthTest}
   */
  constructor(capacity, map, opts = {}) {
    this.cap = capacity;
    this.gravity = opts.gravity ?? 0;
    this.drag = opts.drag ?? 0;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size0 = new Float32Array(capacity);
    this.grow = new Float32Array(capacity);
    this.peakArr = new Float32Array(capacity);
    this.fadeIn = opts.fadeIn ?? 0.15;
    this.alive = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("pcolor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("size", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("alpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, scale: { value: 400 }, maxPx: { value: opts.maxPx ?? 72 } },
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: opts.depthTest ?? true,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = opts.renderOrder ?? 5;
    this.geometry = g;
  }

  setScale(viewportHeight, fovDeg) {
    this.material.uniforms.scale.value = viewportHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  /** p: {x,y,z, vx,vy,vz, life, size, grow, color:[r,g,b]} */
  emit(p) {
    if (this.alive >= this.cap) return;
    const i = this.alive++;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = p.vx || 0; this.vel[i * 3 + 1] = p.vy || 0; this.vel[i * 3 + 2] = p.vz || 0;
    const c = p.color || [1, 1, 1];
    this.col[i * 3] = c[0]; this.col[i * 3 + 1] = c[1]; this.col[i * 3 + 2] = c[2];
    this.life[i] = 0;
    this.maxLife[i] = p.life || 1;
    this.size0[i] = p.size || 0.1;
    this.size[i] = p.size || 0.1;
    this.grow[i] = p.grow || 0;
    this.alpha[i] = 0;
    this.peakArr[i] = p.alpha ?? 1;
  }

  update(dt, wind = 0) {
    let n = this.alive;
    const drag = Math.exp(-this.drag * dt);
    for (let i = 0; i < n; i++) {
      this.life[i] += dt;
      if (this.life[i] >= this.maxLife[i]) {
        // 以最後一個粒子填補
        n--;
        this.copy(n, i);
        i--;
        continue;
      }
      const k = i * 3;
      this.vel[k + 1] -= this.gravity * dt;
      this.vel[k] = this.vel[k] * drag + wind * dt;
      this.vel[k + 1] *= drag;
      this.vel[k + 2] *= drag;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      const fin = Math.min(1, t / this.fadeIn);
      const fout = Math.min(1, (1 - t) / 0.35);
      this.alpha[i] = Math.min(fin, fout) * this.peakArr[i];
      this.size[i] = this.size0[i] * (1 + this.grow[i] * t);
    }
    this.alive = n;
    const g = this.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    g.attributes.pcolor.needsUpdate = true;
  }

  copy(from, to) {
    for (let j = 0; j < 3; j++) {
      this.pos[to * 3 + j] = this.pos[from * 3 + j];
      this.vel[to * 3 + j] = this.vel[from * 3 + j];
      this.col[to * 3 + j] = this.col[from * 3 + j];
    }
    this.life[to] = this.life[from];
    this.maxLife[to] = this.maxLife[from];
    this.size0[to] = this.size0[from];
    this.size[to] = this.size[from];
    this.grow[to] = this.grow[from];
    this.alpha[to] = this.alpha[from];
    this.peakArr[to] = this.peakArr[from];
  }

  clear() {
    this.alive = 0;
    this.geometry.setDrawRange(0, 0);
  }
}

export function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

// ------------------------------------------------------------------ 浮動文字 / 圖示（Sprite，永遠面向鏡頭）
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** 金額 / 文字標籤，例如「+$300」 */
export function textSprite(text, { color = "#3f7a4d", bg = "rgba(251,246,236,0.95)", border = null, size = 0.42 } = {}) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const g = c.getContext("2d");
  g.font = `900 72px ${FONT}`;
  const w = Math.min(500, g.measureText(text).width + 64);
  const x = (512 - w) / 2;
  g.fillStyle = bg;
  roundRect(g, x, 14, w, 100, 50);
  g.fill();
  g.strokeStyle = border || color;
  g.lineWidth = 8;
  roundRect(g, x, 14, w, 100, 50);
  g.stroke();
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  s.scale.set(size * 4, size, 1);
  s.renderOrder = 20;
  s.userData.disposeTex = tex;
  return s;
}

/** 圓形氣泡圖示：驚嘆號、星星、問號、雨雲、蓋章…… */
export function iconSprite(kind, { size = 0.38, color = "#a65a4b" } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const drawBubble = (fill = "rgba(251,246,236,0.97)", stroke = color) => {
    g.fillStyle = fill;
    g.beginPath(); g.arc(64, 58, 48, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.moveTo(52, 100); g.lineTo(64, 124); g.lineTo(76, 100); g.fill();
    g.strokeStyle = stroke; g.lineWidth = 7;
    g.beginPath(); g.arc(64, 58, 48, 0, Math.PI * 2); g.stroke();
  };
  g.textAlign = "center";
  g.textBaseline = "middle";
  switch (kind) {
    case "exclaim":
      drawBubble();
      g.fillStyle = color; g.font = `900 70px ${FONT}`; g.fillText("!", 64, 60);
      break;
    case "question":
      drawBubble();
      g.fillStyle = color; g.font = `900 64px ${FONT}`; g.fillText("?", 64, 60);
      break;
    case "food": {
      drawBubble();
      // 碗 + 蒸氣
      g.fillStyle = "#a65a4b";
      g.beginPath(); g.moveTo(34, 58); g.quadraticCurveTo(64, 100, 94, 58); g.closePath(); g.fill();
      g.fillRect(30, 54, 68, 7);
      g.strokeStyle = "#8a9e8c"; g.lineWidth = 6; g.lineCap = "round";
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(50 + i * 14, 46); g.quadraticCurveTo(58 + i * 14, 34, 50 + i * 14, 22); g.stroke(); }
      break;
    }
    case "heart":
      drawBubble();
      g.fillStyle = "#c9786b"; g.font = `900 58px ${FONT}`; g.fillText("♥", 64, 62);
      break;
    case "sweat":
      drawBubble("rgba(240,244,248,0.97)", "#7f93ae");
      g.fillStyle = "#7f93ae"; g.font = `900 52px ${FONT}`; g.fillText("…", 64, 52);
      break;
    case "stamp":
      g.strokeStyle = "#a33f33"; g.lineWidth = 10;
      g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 4;
      g.beginPath(); g.arc(64, 64, 40, 0, Math.PI * 2); g.stroke();
      g.fillStyle = "#a33f33"; g.font = `900 34px ${FONT}`;
      g.save(); g.translate(64, 64); g.rotate(-0.25); g.fillText("完成", 0, 2); g.restore();
      break;
    case "sold":
      g.strokeStyle = "#a33f33"; g.lineWidth = 10;
      roundRect(g, 10, 30, 108, 68, 10); g.stroke();
      g.fillStyle = "#a33f33"; g.font = `900 36px ${FONT}`;
      g.save(); g.translate(64, 64); g.rotate(-0.2); g.fillText("已購", 0, 2); g.restore();
      break;
    case "cloud": {
      g.fillStyle = "#9aa3ad";
      for (const [x, y, r] of [[40, 56, 26], [64, 44, 32], [90, 56, 26], [64, 66, 26]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = "#7f93ae"; g.lineWidth = 5; g.lineCap = "round";
      for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(36 + i * 18, 96); g.lineTo(30 + i * 18, 118); g.stroke(); }
      break;
    }
    case "down":
      g.fillStyle = "#7f93ae"; g.font = `900 64px ${FONT}`; g.fillText("↓", 64, 64);
      break;
    case "x2":
      drawBubble("rgba(252,240,205,0.98)", "#c9a24b");
      g.fillStyle = "#a07a2c"; g.font = `900 46px ${FONT}`; g.fillText("×2", 64, 60);
      break;
    default:
      drawBubble();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  s.scale.set(size, size, 1);
  s.renderOrder = 21;
  s.userData.disposeTex = tex;
  return s;
}

export function disposeSprite(s) {
  if (!s) return;
  if (s.parent) s.parent.remove(s);
  if (s.userData.disposeTex) s.userData.disposeTex.dispose();
  if (s.material) s.material.dispose();
}

/** 二次貝茲曲線上的點（銅錢 / 地契飛行弧線） */
export function arcPoint(a, b, height, t, out = new THREE.Vector3()) {
  out.lerpVectors(a, b, t);
  out.y += Math.sin(t * Math.PI) * height;
  return out;
}
