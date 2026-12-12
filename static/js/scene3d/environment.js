// V3.0 環境動畫：燈籠搖晃、布招牌擺動、樹葉晃動與落葉、攤販蒸氣、招牌燈光、光點微塵、
// 早晨 / 中午 / 下午（偶爾下雨）/ 晚上 的時段變化與微風
import * as THREE from "three";
import { Particles, particleTex, hexToRgb, nowSec } from "./fx.js";

export const PHASES = ["morning", "noon", "afternoon", "night"];
export const PHASE_LABEL = { auto: "自動", morning: "早晨", noon: "中午", afternoon: "下午", night: "晚上", dusk: "黃昏" }; // dusk 只用於首頁背景
const STEAMY = new Set(["溫體牛肉湯", "擔仔麵", "豬心冬粉", "虱目魚鹹粥"]);
const PHASE_SECONDS = 120;     // 自動模式每個時段 2 分鐘，一天 8 分鐘
const BLEND_SECONDS = 14;

// 各時段的光線設定
const PRESET = {
  morning: { skyTop: "#b7c7d4", skyHor: "#ece5d8", fog: "#e7e4dc", fogNear: 9, fogFar: 34, key: "#ffe0c0", keyI: 2.3, keyPos: [-10, 7, 7], hemiSky: "#e5ecf1", hemiGround: "#b3a491", hemiI: 0.9, rimI: 0.9, exposure: 0.95, lantern: 0.18, sign: 0.18, night: 0 },
  noon: { skyTop: "#9fb8cc", skyHor: "#e4ded2", fog: "#dcd8cc", fogNear: 18, fogFar: 46, key: "#fff0d8", keyI: 3.2, keyPos: [-6, 13, 7], hemiSky: "#dfe7ef", hemiGround: "#a89580", hemiI: 0.82, rimI: 1.15, exposure: 0.96, lantern: 0.12, sign: 0.15, night: 0 },
  afternoon: { skyTop: "#b2aaa4", skyHor: "#e6d4bc", fog: "#d9cfc0", fogNear: 15, fogFar: 42, key: "#ffcf9c", keyI: 2.5, keyPos: [-9, 8, 4], hemiSky: "#e3ddd5", hemiGround: "#a48c74", hemiI: 0.8, rimI: 1.0, exposure: 0.95, lantern: 0.3, sign: 0.25, night: 0.1 },
  // V4.8 首頁背景：橘紅晚霞 + 深藍天空，燈籠與招牌點亮
  dusk: { skyTop: "#27305a", skyHor: "#f0915c", fog: "#7a5a66", fogNear: 16, fogFar: 44, key: "#ffb27a", keyI: 1.9, keyPos: [-11, 4.5, 6], hemiSky: "#8e8fc0", hemiGround: "#5b4236", hemiI: 0.62, rimI: 1.1, exposure: 1.02, lantern: 1.35, sign: 0.9, night: 0.55 },
  night: { skyTop: "#18233a", skyHor: "#3b4660", fog: "#2b3346", fogNear: 14, fogFar: 40, key: "#a9bce6", keyI: 0.7, keyPos: [6, 12, -2], hemiSky: "#3a4763", hemiGround: "#2c2822", hemiI: 0.42, rimI: 0.45, exposure: 0.95, lantern: 1.5, sign: 0.95, night: 1 },
};
// 下雨時套用的修正
const RAIN = { skyTop: "#8e979f", skyHor: "#c3c3bd", fog: "#b9bcbb", fogNear: 10, fogFar: 32, keyI: 1.2, hemiI: 0.95 };

const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

function lerpPreset(a, b, t) {
  const out = {};
  for (const k of Object.keys(a)) {
    const va = a[k], vb = b[k] ?? va;
    if (typeof va === "string") out[k] = "#" + tmpA.set(va).lerp(tmpB.set(vb), t).getHexString();
    else if (Array.isArray(va)) out[k] = va.map((x, i) => x + (vb[i] - x) * t);
    else out[k] = va + (vb - va) * t;
  }
  return out;
}

export class Environment {
  constructor(board) {
    this.board = board;
    this.scene = board.scene;
    this.mode = "auto";
    this.t0 = nowSec();
    this.wind = 0;
    this.gust = 0;
    this.nextGust = 6;
    this.rain = 0;            // 0~1
    this.rainCycle = -1;
    this.rainThisCycle = false;
    this.ambient = true;      // prefers-reduced-motion 時關閉
    this.low = false;
    this.phaseName = "noon";
    this.buildSky();
    this.collect();
    this.buildParticles();
    this.buildNightLights();
    this.buildHalos();
    this.apply(PRESET.noon, 0);
  }

  // ---------------------------------------------------------------- 天空、星星、月亮
  buildSky() {
    this.scene.background = null;
    const uniforms = { top: { value: new THREE.Color(PRESET.noon.skyTop) }, hor: { value: new THREE.Color(PRESET.noon.skyHor) } };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: "uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float h = clamp(vP.y * 1.6 + 0.08, 0.0, 1.0); gl_FragColor = vec4(mix(hor, top, pow(h, 0.8)), 1.0); }",
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 16), mat);
    this.sky.renderOrder = -10;
    this.sky.name = "skyDome";
    this.scene.add(this.sky);
    // 星星
    const n = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, el = 0.15 + Math.random() * 1.2;
      pos[i * 3] = Math.cos(a) * Math.cos(el) * 70;
      pos[i * 3 + 1] = Math.sin(el) * 70;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(el) * 70;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: "#fff6dd", size: 0.5, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, fog: false, map: particleTex.soft() }));
    this.stars.renderOrder = -9;
    this.scene.add(this.stars);
    // 月亮
    const moonMat = new THREE.SpriteMaterial({ map: particleTex.soft(), color: "#fff4d2", transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.moon = new THREE.Sprite(moonMat);
    this.moon.scale.set(9, 9, 1);
    this.moon.position.set(18, 30, -60);
    this.moon.renderOrder = -8;
    const core = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshBasicMaterial({ color: "#fdf3d6", transparent: true, opacity: 0, fog: false }));
    core.position.set(18, 30, -59.5);
    core.lookAt(0, 0, 0);
    core.renderOrder = -7;
    this.moonCore = core;
    this.scene.add(this.moon, core);
  }

  // ---------------------------------------------------------------- 收集會動的物件與材質
  collect() {
    this.sways = [];
    this.signs = [];
    this.lanternMats = new Set();
    this.lampMats = new Set();
    this.steamPoints = [];
    this.leafPoints = [];
    this.wetMats = [];
    const v = new THREE.Vector3();
    this.scene.updateMatrixWorld(true);
    this.scene.traverse((o) => {
      if (o.name === "lantern") this.sways.push({ o, kind: "lantern", base: o.rotation.clone(), ph: o.position.x * 1.3 + o.position.z * 0.7 + Math.random() });
      else if (o.name === "banner") this.sways.push({ o, kind: "banner", base: o.rotation.clone(), ph: Math.random() * 6 });
      else if (o.name === "foliage") {
        this.sways.push({ o, kind: "foliage", base: o.rotation.clone(), ph: Math.random() * 6 });
        o.getWorldPosition(v);
        this.leafPoints.push(v.clone().add(new THREE.Vector3(0, 0.9 * o.parent.scale.y, 0)));
      } else if (o.name === "flagCloth") this.sways.push({ o, kind: "flag", base: o.rotation.clone(), ph: Math.random() * 6 });
      else if (o.name === "food-xiaolongbao" || o.name === "food-beefsoup" || o.name === "cart") {
        o.getWorldPosition(v);
        this.steamPoints.push(v.clone().add(new THREE.Vector3(o.name === "cart" ? -0.1 : 0, o.name === "cart" ? 0.55 : 0.12, 0)));
      } else if (o.name === "foodModel" && STEAMY.has(o.userData.food)) {
        // 湯品、麵類、粥才冒蒸氣
        o.getWorldPosition(v);
        this.steamPoints.push(v.clone().add(new THREE.Vector3(0, 0.1, 0)));
      }
      if (o.isMesh && o.material && !Array.isArray(o.material)) {
        const m = o.material;
        if (m.userData.lantern) this.lanternMats.add(m);
        if (m.userData.lamp) this.lampMats.add(m);
      }
    });
    for (const t of this.board.tiles) {
      const lm = t.landmark;
      if (lm && lm.userData.signMat) this.signs.push({ mat: lm.userData.signMat, ph: Math.random() * 10 });
    }
    // 地面材質（下雨時變濕、反光）
    if (this.board.groundMats) for (const m of this.board.groundMats) this.wetMats.push({ mat: m, rough: m.roughness });
  }

  buildParticles() {
    this.steam = new Particles(260, particleTex.soft(), { drag: 0.6, fadeIn: 0.25, renderOrder: 6 });
    this.leaves = new Particles(40, particleTex.leaf(), { gravity: 0.25, drag: 0.8, renderOrder: 6 });
    this.dust = new Particles(80, particleTex.soft(), { additive: true, drag: 0.2, fadeIn: 0.3, renderOrder: 7 });
    this.drips = new Particles(60, particleTex.soft(), { gravity: 6, renderOrder: 6 });
    this.scene.add(this.steam.points, this.leaves.points, this.dust.points, this.drips.points);
    this.steamAcc = 0;
    this.leafAcc = 0;
    this.dustAcc = 0;
    this.dripAcc = 0;
    // 雨滴：線段
    const n = 900;
    this.rainN = n;
    this.rainPos = new Float32Array(n * 6);
    this.rainVel = new Float32Array(n);
    for (let i = 0; i < n; i++) this.resetDrop(i, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.rainPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rainLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: "#9fb0c2", transparent: true, opacity: 0, depthWrite: false }));
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
    // 屋簷滴水位置：遠側店面騎樓前緣
    this.eaves = [];
    for (const t of this.board.tiles) {
      if (t.landmark && t.landmark.userData.signMat && t.side === "top") {
        const p = t.landmark.position;
        this.eaves.push(new THREE.Vector3(p.x, 0.62, p.z + 0.4));
      }
    }
  }

  resetDrop(i, randomY = false) {
    const x = (Math.random() - 0.5) * 20, z = (Math.random() - 0.5) * 15;
    const y = randomY ? Math.random() * 10 : 9 + Math.random() * 2;
    const k = i * 6;
    this.rainPos[k] = x; this.rainPos[k + 1] = y; this.rainPos[k + 2] = z;
    this.rainPos[k + 3] = x - 0.03; this.rainPos[k + 4] = y - 0.28; this.rainPos[k + 5] = z;
    this.rainVel[i] = 9 + Math.random() * 3;
  }

  /** V4.0：夜間燈籠與路燈的柔和光暈（加法混合的光點，不需要後製特效） */
  buildHalos() {
    const pts = [];
    const v = new THREE.Vector3();
    for (const s of this.sways) {
      if (s.kind !== "lantern" || !s.o.visible) continue;
      s.o.getWorldPosition(v);
      pts.push(v.x, v.y - 0.12 * s.o.scale.y * (s.o.parent ? s.o.parent.scale.y : 1), v.z);
    }
    for (const p of this.board.lampPoints || []) pts.push(p.x, p.y, p.z);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    this.halos = new THREE.Points(g, new THREE.PointsMaterial({
      map: particleTex.soft(), color: "#ffb36b", size: 0.75, sizeAttenuation: true,
      transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.halos.renderOrder = 4;
    this.halos.frustumCulled = false;
    this.scene.add(this.halos);
  }

  buildNightLights() {
    this.pointLights = [];
    for (const [x, z] of [[-3, -3.9], [3.2, 3.9]]) {
      const l = new THREE.PointLight("#ffb46a", 0, 9, 1.6);
      l.position.set(x, 1.6, z);
      this.scene.add(l);
      this.pointLights.push(l);
    }
  }

  // ---------------------------------------------------------------- 設定
  setMode(mode) {
    this.mode = PHASE_LABEL[mode] ? mode : "auto";
    this.forceApply = true;
  }

  setLow(low) {
    this.low = low;
    if (low) { this.dust.clear(); this.leaves.clear(); }
  }

  setAmbient(on) {
    this.ambient = on;
    if (!on) {
      for (const s of this.sways) s.o.rotation.copy(s.base);
      this.steam.clear(); this.leaves.clear(); this.dust.clear(); this.drips.clear();
    }
  }

  /** 目前時段與天氣（給介面顯示） */
  status() {
    return { mode: this.mode, phase: this.phaseName, label: PHASE_LABEL[this.phaseName], rain: this.rain > 0.3 };
  }

  // ---------------------------------------------------------------- 時段計算
  computePreset(now) {
    let a, b, t, rainTarget = 0;
    if (this.mode !== "auto") {
      a = b = PRESET[this.mode];
      t = 0;
      this.phaseName = this.mode;
      rainTarget = this.mode === "afternoon" ? 1 : 0;
    } else if (!this.ambient) {
      a = b = PRESET.noon;
      t = 0;
      this.phaseName = "noon";
    } else {
      const el = now - this.t0;
      const cycle = Math.floor(el / (PHASE_SECONDS * 4));
      if (cycle !== this.rainCycle) {
        this.rainCycle = cycle;
        this.rainThisCycle = Math.random() < 0.6; // 下午「偶爾」下雨
      }
      const s = el % (PHASE_SECONDS * 4);
      const idx = Math.floor(s / PHASE_SECONDS);
      const into = s - idx * PHASE_SECONDS;
      a = PRESET[PHASES[idx]];
      b = PRESET[PHASES[(idx + 1) % 4]];
      t = into > PHASE_SECONDS - BLEND_SECONDS ? (into - (PHASE_SECONDS - BLEND_SECONDS)) / BLEND_SECONDS : 0;
      this.phaseName = PHASES[t > 0.5 ? (idx + 1) % 4 : idx];
      if (PHASES[idx] === "afternoon" && this.rainThisCycle && into > 15 && into < PHASE_SECONDS - 20) rainTarget = 1;
    }
    return { p: lerpPreset(a, b, t * t * (3 - 2 * t)), rainTarget };
  }

  apply(p, rain) {
    const b = this.board;
    const q = rain > 0 ? lerpPreset(p, { ...p, ...RAIN }, rain) : p;
    this.sky.material.uniforms.top.value.set(q.skyTop);
    this.sky.material.uniforms.hor.value.set(q.skyHor);
    this.scene.fog.color.set(q.fog);
    this.scene.fog.near = q.fogNear;
    this.scene.fog.far = q.fogFar;
    b.key.color.set(q.key);
    const dim = b.dimLevel ?? 1;
    b.key.intensity = q.keyI * (0.85 + dim * 0.15);
    b.key.position.set(...q.keyPos);
    b.hemi.color.set(q.hemiSky);
    b.hemi.groundColor.set(q.hemiGround);
    b.hemi.intensity = q.hemiI * dim;
    b.rim.intensity = q.rimI;
    b.renderer.toneMappingExposure = q.exposure;
    this.nightLevel = q.night;
    this.stars.material.opacity = q.night * 0.9;
    if (this.halos) this.halos.material.opacity = Math.max(0, q.night - 0.05) * 0.85 + q.lantern * 0.04;
    this.moon.material.opacity = q.night * 0.55;
    this.moonCore.material.opacity = q.night;
    for (const m of this.lanternMats) m.emissiveIntensity = q.lantern;
    for (const m of this.lampMats) m.emissiveIntensity = 0.6 + q.night * 2.2;
    this.signLevel = q.sign;
    for (const l of this.pointLights) l.intensity = this.low ? 0 : q.night * 2.2;
    // 濕潤地面
    for (const w of this.wetMats) w.mat.roughness = w.rough - rain * 0.45;
    b.scene.environmentIntensity = (0.32 - q.night * 0.25) + rain * 0.2;
  }

  // ---------------------------------------------------------------- 每格更新
  /** V4.8：從指定時段的光線在 sec 秒內平順過渡到目前時段（開場「天亮出發」用） */
  transitionFrom(mode, sec = 2.4) {
    const src = PRESET[mode];
    this.blend = src ? { src, dur: sec, t0: null } : null;
  }

  update(dt, now) {
    let { p, rainTarget } = this.computePreset(now);
    if (this.blend) {
      if (this.blend.t0 === null) this.blend.t0 = now;
      const k = Math.min(1, (now - this.blend.t0) / this.blend.dur);
      p = lerpPreset(this.blend.src, p, k * k * (3 - 2 * k));
      if (k >= 1) this.blend = null;
    }
    this.rain += (rainTarget - this.rain) * (1 - Math.exp(-dt * (this.mode === "auto" ? 0.4 : 2)));
    if (Math.abs(rainTarget - this.rain) < 0.002) this.rain = rainTarget;
    this.apply(p, this.rain);

    // 微風：平常輕微，不定時一陣較強的風
    if (now > this.nextGust) {
      this.gustT = now;
      this.nextGust = now + 7 + Math.random() * 9;
    }
    const gt = (now - (this.gustT ?? -10)) / 3;
    this.gust = gt >= 0 && gt < 1 ? Math.sin(gt * Math.PI) : 0;
    this.wind = (0.25 + this.gust * 0.9 + this.rain * 0.4) * (this.ambient ? 1 : 0);

    // 招牌燈光：柔和亮度 + 偶爾細微閃爍
    for (const s of this.signs) {
      const flick = Math.sin(now * 3 + s.ph) * 0.03 + (Math.sin(now * 17 + s.ph * 3) > 0.985 ? -0.12 : 0);
      s.mat.userData.base = this.signLevel;
      s.mat.emissiveIntensity = Math.max(0.05, (s.mat.userData.boost || 0) + this.signLevel * (s.mat.userData.owned ? 1.8 : 1) + (this.ambient ? flick : 0));
    }

    if (!this.ambient) {
      this.rainLines.visible = false;
      return;
    }
    // 擺動
    const w = this.wind;
    for (const s of this.sways) {
      const o = s.o, b = s.base;
      switch (s.kind) {
        case "lantern":
          o.rotation.z = b.z + Math.sin(now * 1.4 + s.ph) * (0.06 + w * 0.12);
          o.rotation.x = b.x + Math.sin(now * 1.1 + s.ph * 0.7) * (0.03 + w * 0.06);
          break;
        case "banner":
          o.rotation.x = b.x - (0.05 + w * 0.25) - Math.sin(now * 2.3 + s.ph) * (0.04 + w * 0.12);
          o.rotation.z = b.z + Math.sin(now * 1.7 + s.ph) * 0.04;
          break;
        case "foliage":
          o.rotation.z = b.z + Math.sin(now * 0.9 + s.ph) * (0.015 + w * 0.04);
          o.rotation.x = b.x + Math.sin(now * 0.7 + s.ph) * (0.01 + w * 0.03);
          break;
        case "flag":
          o.rotation.y = b.y + Math.sin(now * 3.2 + s.ph) * (0.15 + w * 0.3);
          break;
        default: break;
      }
    }
    // 蒸氣
    const lowK = this.low ? 0.4 : 1;
    this.steamAcc += dt * this.steamPoints.length * 2.2 * lowK;
    while (this.steamAcc > 1) {
      this.steamAcc -= 1;
      const e = this.steamPoints[Math.floor(Math.random() * this.steamPoints.length)];
      if (!e) break;
      this.steam.emit({ x: e.x + (Math.random() - 0.5) * 0.08, y: e.y, z: e.z + (Math.random() - 0.5) * 0.08, vx: (Math.random() - 0.5) * 0.05, vy: 0.28 + Math.random() * 0.15, vz: (Math.random() - 0.5) * 0.05, life: 1.6 + Math.random() * 0.8, size: 0.12, grow: 2.2, alpha: 0.32, color: [1, 1, 1] });
    }
    this.steam.update(dt, w * 0.15);
    // 落葉
    if (!this.low) {
      this.leafAcc += dt * (0.35 + this.gust * 2.5);
      while (this.leafAcc > 1 && this.leafPoints.length) {
        this.leafAcc -= 1;
        const e = this.leafPoints[Math.floor(Math.random() * this.leafPoints.length)];
        const col = Math.random() > 0.5 ? hexToRgb("#8fa786") : hexToRgb("#c9a26a");
        this.leaves.emit({ x: e.x + (Math.random() - 0.5) * 0.5, y: e.y, z: e.z + (Math.random() - 0.5) * 0.5, vx: 0.2 + Math.random() * 0.2, vy: -0.05, vz: (Math.random() - 0.5) * 0.2, life: 4 + Math.random() * 2, size: 0.09, alpha: 0.95, color: col });
      }
      // 光點微塵
      this.dustAcc += dt * 9;
      while (this.dustAcc > 1) {
        this.dustAcc -= 1;
        const warm = this.nightLevel > 0.5 ? [1, 0.75, 0.45] : [1, 0.95, 0.8];
        this.dust.emit({ x: (Math.random() - 0.5) * 11, y: 0.4 + Math.random() * 2.2, z: (Math.random() - 0.5) * 7, vx: (Math.random() - 0.5) * 0.06, vy: 0.03 + Math.random() * 0.04, vz: (Math.random() - 0.5) * 0.06, life: 5 + Math.random() * 3, size: 0.035 + Math.random() * 0.03, alpha: 0.35 + this.nightLevel * 0.4, color: warm });
      }
    }
    this.leaves.update(dt, w * 0.5);
    this.dust.update(dt, w * 0.05);
    // 雨滴 + 屋簷滴水
    const rainOn = this.rain > 0.02;
    this.rainLines.visible = rainOn;
    if (rainOn) {
      this.rainLines.material.opacity = 0.75 * this.rain;
      const active = Math.floor(this.rainN * this.rain * (this.low ? 0.35 : 1));
      this.rainLines.geometry.setDrawRange(0, active * 2);
      for (let i = 0; i < active; i++) {
        const k = i * 6;
        const dy = this.rainVel[i] * dt;
        const dx = -w * 0.6 * dt;
        this.rainPos[k + 1] -= dy; this.rainPos[k + 4] -= dy;
        this.rainPos[k] += dx; this.rainPos[k + 3] += dx;
        if (this.rainPos[k + 4] < 0) this.resetDrop(i);
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
      this.dripAcc += dt * this.eaves.length * 1.4 * this.rain;
      while (this.dripAcc > 1 && this.eaves.length) {
        this.dripAcc -= 1;
        const e = this.eaves[Math.floor(Math.random() * this.eaves.length)];
        this.drips.emit({ x: e.x + (Math.random() - 0.5) * 0.8, y: e.y, z: e.z, life: 0.35, size: 0.035, alpha: 0.8, color: [0.85, 0.9, 0.95] });
      }
    }
    this.drips.update(dt);
  }

  setParticleScale(h, fov) {
    for (const s of [this.steam, this.leaves, this.dust, this.drips]) s.setScale(h, fov);
    this.stars.material.size = 0.5;
  }
}
