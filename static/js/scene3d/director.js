// V4.0 運鏡：預設鏡頭之上疊加「事件鏡頭」，以約 0.4 秒緩入緩出切換，可隨時跳過回到預設鏡頭
import * as THREE from "three";
import { nowSec, ease } from "./fx.js";

const V3 = THREE.Vector3;
const DEG = Math.PI / 180;

function copyPose(p) {
  return { pos: p.pos.clone(), target: p.target.clone(), up: p.up.clone(), fov: p.fov, off: p.off };
}

function lerpPose(a, b, t, out) {
  out.pos.lerpVectors(a.pos, b.pos, t);
  out.target.lerpVectors(a.target, b.target, t);
  out.up.lerpVectors(a.up, b.up, t).normalize();
  out.fov = a.fov + (b.fov - a.fov) * t;
  out.off = a.off + (b.off - a.off) * t;
  return out;
}

export class CameraDirector {
  constructor(board) {
    this.b = board;
    this.enabled = true;        // 自動切鏡開關（關閉時事件鏡頭不作用）
    this.shot = null;           // { fn: () => pose, name }
    this.from = null;           // 轉場起點
    this.t0 = 0;
    this.dur = 0.4;
    this.easing = ease.inOut;
    this.actual = null;
  }

  /** 是否有事件鏡頭或轉場進行中 */
  get busy() {
    return !!this.shot || (this.from && nowSec() - this.t0 < this.dur);
  }

  /** 以預設鏡頭方向為基準，對準某個點的鏡頭 */
  focus(target, { dist = 2.6, pitch = 34, yaw = 0, fov = 40 } = {}) {
    const base = this.b.defYaw !== undefined ? this.b.defYaw : this.b.azimuth;
    const az = base + yaw * DEG;
    const p = pitch * DEG;
    const t = target.clone();
    return {
      pos: new V3(t.x + dist * Math.cos(p) * Math.sin(az), t.y + dist * Math.sin(p), t.z + dist * Math.cos(p) * Math.cos(az)),
      target: t, up: new V3(0, 1, 0), fov, off: 0,
    };
  }

  look(pos, target, fov = 40) {
    return { pos: pos.clone(), target: target.clone(), up: new V3(0, 1, 0), fov, off: 0 };
  }

  /** 切到事件鏡頭；pose 可以是物件或回傳物件的函式（鏡頭可跟著物件移動） */
  cut(pose, { dur = 0.4, name = "", force = false, easing = ease.inOut } = {}) {
    if ((!this.enabled || this.suppressed) && !force) return false; // 全景模式不切特寫
    this.startTransition(dur, easing);
    this.shot = { fn: typeof pose === "function" ? pose : () => pose, name };
    return true;
  }

  /** 立即切到某個鏡頭（不轉場，例如開場的第一個畫面） */
  cutNow(pose, name = "") {
    this.shot = { fn: () => pose, name };
    this.from = null;
    this.actual = copyPose(pose);
  }

  /** 回到預設鏡頭 */
  release({ dur = 0.4, easing = ease.inOut } = {}) {
    if (!this.shot) return;
    this.startTransition(dur, easing);
    this.shot = null;
  }

  /** 立即結束轉場（跳過動畫） */
  snap({ keepShot = false } = {}) {
    if (!keepShot) this.shot = null;
    this.from = null;
  }

  startTransition(dur, easing) {
    this.from = this.actual ? copyPose(this.actual) : null;
    this.t0 = nowSec();
    this.dur = dur;
    this.easing = easing;
  }

  /** 輸入預設鏡頭，輸出實際鏡頭 */
  resolve(def) {
    const desired = this.shot ? this.shot.fn() : def;
    if (!this.actual) this.actual = copyPose(desired);
    if (this.from) {
      const t = Math.min(1, (nowSec() - this.t0) / this.dur);
      lerpPose(this.from, desired, this.easing(t), this.actual);
      if (t >= 1) this.from = null;
    } else {
      this.actual.pos.copy(desired.pos);
      this.actual.target.copy(desired.target);
      this.actual.up.copy(desired.up);
      this.actual.fov = desired.fov;
      this.actual.off = desired.off;
    }
    return this.actual;
  }

  info() {
    return { shot: this.shot ? this.shot.name || "shot" : null, transitioning: !!this.from, enabled: this.enabled };
  }
}
