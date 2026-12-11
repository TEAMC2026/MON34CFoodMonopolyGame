// V3.0 角色動畫：待機（呼吸、眨眼、張望、各角色小動作）、走路、特殊動作與表情
// 直接操作 V2.0 角色預留的部位樞紐（userData.parts），不需要骨架或外部動畫檔
import * as THREE from "three";
import { nowSec } from "./fx.js";

const TAU = Math.PI * 2;
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const bell = (t) => Math.sin(clamp01(t) * Math.PI);            // 0→1→0
const env = (t, a = 0.18, b = 0.2) => Math.min(clamp01(t / a), clamp01((1 - t) / b)); // 進場 / 退場包絡

// 各動作的預設長度（秒）；Infinity 代表持續到被清除
export const ACTION_DUR = {
  lookUp: 1.3, sniff: 1.4, cheer: 1.1, stamp: 1.5, pay: 1.2, correct: 1.3, wrong: 1.4, wave: 1.3,
  readCard: 1.2, surprised: 0.9, sad: 1.4, clap: Infinity, victory: Infinity, sigh: Infinity, hop: 0.45,
};

export class CharacterRig {
  constructor(character, seed = 0) {
    this.ch = character;
    this.parts = character.userData.parts;
    this.species = character.userData.species;
    this.seed = seed;
    this.rest = new Map();
    for (const obj of Object.values(this.parts)) {
      if (!obj || this.rest.has(obj)) continue;
      this.rest.set(obj, { p: obj.position.clone(), r: obj.rotation.clone(), s: obj.scale.clone() });
    }
    this.walkAmt = 0;
    this.walkTarget = 0;
    this.walkPhase = 0;
    this.action = null;
    this.lift = 0;              // 動作造成的身體高度（棋子群組會加上）
    this.nextBlink = 1 + Math.random() * 3;
    this.blinkT = -1;
    this.look = { t0: -10, dur: 0, yaw: 0, pitch: 0 };
    this.nextLook = 3 + Math.random() * 4;
    this.quirkT = -10;
    this.nextQuirk = 4 + Math.random() * 5;
    this.held = null;
    this.crown = null;
    this.ambient = true;
  }

  /** 開始動作，回傳動作物件（含 promise）；dur 省略時使用預設長度 */
  play(name, dur) {
    this.stopAction();
    const d = dur ?? ACTION_DUR[name] ?? 1;
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    this.action = { name, t0: nowSec(), dur: d, resolve, promise };
    return this.action;
  }

  stopAction() {
    if (this.action) {
      const a = this.action;
      this.action = null;
      a.resolve();
    }
    this.lift = 0;
  }

  /** 在右手（或左手）拿道具 */
  hold(obj, hand = "R") {
    this.clearHold();
    const paw = this.parts[`arm${hand}Paw`];
    if (!paw) return;
    // 原本手上的配件先藏起來
    if (this.parts.prop && this.parts.prop.parent === paw) this.parts.prop.visible = false;
    obj.position.set(0, -0.03, 0.06);
    paw.add(obj);
    this.held = { obj, hand };
  }

  clearHold() {
    if (!this.held) return;
    const { obj } = this.held;
    if (obj.parent) obj.parent.remove(obj);
    this.held = null;
    if (this.parts.prop) this.parts.prop.visible = true;
  }

  /** 戴上王冠（取下探險帽） */
  setCrown(crown) {
    this.clearCrown();
    if (!crown) return;
    const hat = this.parts.hat;
    hat.visible = false;
    crown.position.copy(hat.position);
    crown.position.y += 0.02;
    crown.scale.setScalar(1.25);
    this.parts.head.add(crown);
    this.crown = crown;
  }

  clearCrown() {
    if (this.crown && this.crown.parent) this.crown.parent.remove(this.crown);
    this.crown = null;
    if (this.parts.hat) this.parts.hat.visible = true;
  }

  /** 每格更新姿勢 */
  update(dt, now, { moving = false, speed = 1 } = {}) {
    const P = this.parts;
    // 回到原始姿勢
    for (const [obj, r] of this.rest) {
      obj.position.copy(r.p);
      obj.rotation.copy(r.r);
      obj.scale.copy(r.s);
    }
    this.walkTarget = moving ? 1 : 0;
    this.walkAmt += (this.walkTarget - this.walkAmt) * (1 - Math.exp(-dt * 14));
    if (this.walkAmt > 0.01) this.walkPhase += dt * 15 * speed;
    const ph = this.seed * 1.7;
    const amb = this.ambient ? 1 : 0;

    // ---------- 待機 ----------
    const breath = Math.sin(now * 2.1 + ph);
    P.body.scale.y *= 1 + breath * 0.022 * amb;
    P.body.scale.x *= 1 - breath * 0.008 * amb;
    P.head.position.y += breath * 0.004 * amb;
    P.head.rotation.z += Math.sin(now * 0.8 + ph) * 0.035 * amb;
    for (const [k, s] of [["earL", -1], ["earR", 1]]) {
      if (P[k]) P[k].rotation.z += Math.sin(now * 1.6 + ph + s) * 0.05 * amb;
    }
    if (P.tail) {
      const tailAmp = { squirrel: 0.28, fox: 0.22, cat: 0.18, rabbit: 0.08, bear: 0.06 }[this.species] ?? 0.1;
      P.tail.rotation.y += Math.sin(now * 1.9 + ph) * tailAmp * amb;
      P.tail.rotation.x += Math.sin(now * 1.3 + ph) * tailAmp * 0.3 * amb;
    }
    P.armL.rotation.z += Math.sin(now * 1.2 + ph) * 0.03 * amb;
    P.armR.rotation.z -= Math.sin(now * 1.2 + ph + 0.5) * 0.03 * amb;

    // 眨眼
    let eyeY = 1;
    if (amb) {
      if (now > this.nextBlink && this.blinkT < 0) this.blinkT = now;
      if (this.blinkT >= 0) {
        const bt = (now - this.blinkT) / 0.14;
        if (bt >= 1) { this.blinkT = -1; this.nextBlink = now + 2 + Math.random() * 3.5; }
        else eyeY = 1 - bell(bt) * 0.92;
      }
    }

    // 左右張望 / 抬頭看招牌 / 低頭看地圖
    if (amb && !this.action && this.walkAmt < 0.1 && now > this.nextLook) {
      const r = Math.random();
      this.look = { t0: now, dur: 1.6, yaw: r < 0.5 ? (Math.random() - 0.5) * 1.1 : 0, pitch: r < 0.5 ? 0 : (r < 0.8 ? -0.3 : 0.28) };
      this.nextLook = now + 4 + Math.random() * 5;
    }
    const lk = (now - this.look.t0) / this.look.dur;
    if (lk >= 0 && lk < 1 && !this.action) {
      const e = env(lk, 0.25, 0.25);
      P.head.rotation.y += this.look.yaw * e;
      P.head.rotation.x += this.look.pitch * e;
    }

    // 各角色小動作：兔子動耳朵、松鼠搖尾巴、小熊摸肚子、狐狸甩尾、貓咪捲尾巴
    if (amb && !this.action && this.walkAmt < 0.1 && now > this.nextQuirk) {
      this.quirkT = now;
      this.nextQuirk = now + 5 + Math.random() * 6;
    }
    const qt = (now - this.quirkT) / 1.4;
    if (qt >= 0 && qt < 1 && !this.action) {
      const e = env(qt, 0.15, 0.2);
      switch (this.species) {
        case "rabbit":
          if (P.earL) P.earL.rotation.x += Math.sin(qt * 40) * 0.25 * e;
          if (P.earR) P.earR.rotation.z -= 0.3 * e;
          break;
        case "squirrel":
          if (P.tail) P.tail.rotation.y += Math.sin(qt * 30) * 0.5 * e;
          break;
        case "bear":
          P.armR.rotation.x -= 0.9 * e;
          P.armR.rotation.z -= 0.55 * e;
          P.armR.rotation.x += Math.sin(qt * 28) * 0.12 * e;
          eyeY = Math.min(eyeY, 1 - 0.55 * e);
          break;
        case "fox":
          if (P.tail) P.tail.rotation.y += Math.sin(qt * 18) * 0.6 * e;
          break;
        case "cat":
          if (P.tail) P.tail.rotation.x -= 0.5 * e;
          P.head.rotation.z += 0.18 * e;
          break;
        default: break;
      }
    }

    // ---------- 走路 ----------
    const w = this.walkAmt;
    if (w > 0.01) {
      const s = Math.sin(this.walkPhase);
      P.legL.rotation.x += s * 0.75 * w;
      P.legR.rotation.x -= s * 0.75 * w;
      P.armL.rotation.x -= s * 0.65 * w;
      P.armR.rotation.x += s * 0.65 * w;
      P.body.position.y += Math.abs(Math.cos(this.walkPhase)) * 0.025 * w;
      P.body.rotation.z += s * 0.05 * w;
      P.head.rotation.x += 0.06 * w;
      if (P.earL) P.earL.rotation.x += Math.abs(s) * 0.25 * w;
      if (P.earR) P.earR.rotation.x += Math.abs(s) * 0.25 * w;
      if (P.tail) P.tail.rotation.y += s * 0.35 * w;
    }

    // ---------- 特殊動作 ----------
    this.lift = 0;
    let eyes = { y: 1, x: 1, rz: 0 };
    const a = this.action;
    if (a) {
      const el = now - a.t0;
      const t = a.dur === Infinity ? el : clamp01(el / a.dur);
      eyes = this.applyAction(a.name, t, el, eyes) || eyes;
      if (a.dur !== Infinity && el >= a.dur) this.stopAction();
    }
    for (const k of ["eyeL", "eyeR"]) {
      const e = P[k];
      if (!e) continue;
      e.scale.y *= eyes.y * eyeY;
      e.scale.x *= eyes.x;
      e.rotation.z += (k === "eyeL" ? -1 : 1) * eyes.rz;
    }
  }

  /** 依動作名稱設定姿勢；t 為 0~1 進度（持續動作為經過秒數） */
  applyAction(name, t, el, eyes) {
    const P = this.parts;
    const armsUp = (k) => { P.armL.rotation.z -= 2.55 * k; P.armR.rotation.z += 2.55 * k; };
    switch (name) {
      case "hop": {
        this.lift = bell(t) * 0.12;
        return eyes;
      }
      case "lookUp": { // 抵達店家：跳一下、抬頭看招牌、聞香氣
        const e = env(t, 0.2, 0.2);
        this.lift = t < 0.3 ? bell(t / 0.3) * 0.14 : 0;
        P.head.rotation.x -= 0.42 * e;
        if (t > 0.35 && t < 0.8) P.head.position.y += Math.sin(el * 26) * 0.008;
        if (P.earL) P.earL.rotation.z += 0.12 * e;
        if (P.earR) P.earR.rotation.z -= 0.12 * e;
        P.armL.rotation.z -= 0.25 * e;
        P.armR.rotation.z += 0.25 * e;
        return { y: t > 0.45 ? 0.4 : 1.15, x: 1, rz: 0 };
      }
      case "sniff": { // 抵達店家（面向鏡頭）：開心跳起、張開雙手、聞到香氣陶醉
        const e = env(t, 0.15, 0.2);
        this.lift = t < 0.32 ? bell(t / 0.32) * 0.18 : 0;
        P.armL.rotation.z -= 0.9 * e;
        P.armR.rotation.z += 0.9 * e;
        P.armL.rotation.x -= 0.35 * e;
        P.armR.rotation.x -= 0.35 * e;
        if (t > 0.35 && t < 0.85) {
          P.head.position.y += Math.sin(el * 24) * 0.008;   // 吸鼻子
          P.head.rotation.x -= 0.12 * Math.sin(((t - 0.35) / 0.5) * Math.PI);
          P.head.rotation.z += Math.sin(el * 5) * 0.08;
        }
        if (P.earL) P.earL.rotation.z += 0.12 * e;
        if (P.earR) P.earR.rotation.z -= 0.12 * e;
        return { y: t > 0.35 ? 0.35 : 1.15, x: 1.05, rz: 0 };
      }
      case "cheer": { // 獲得獎勵：開心跳躍、雙手舉起
        const e = env(t, 0.15, 0.2);
        this.lift = bell(clamp01((t - 0.1) / 0.55)) * 0.28;
        armsUp(e);
        return { y: 0.35, x: 1.05, rz: 0 };
      }
      case "stamp": { // 購買：右手蓋章 → 雙手舉地契
        if (t < 0.55) {
          const k = t / 0.55;
          const raise = k < 0.5 ? k / 0.5 : 1 - (k - 0.5) / 0.5 * 0.7;
          P.armR.rotation.x -= 1.9 * raise;
          P.body.rotation.x += 0.12 * raise;
        } else {
          const k = env((t - 0.55) / 0.45, 0.3, 0.25);
          armsUp(k);
          this.lift = bell((t - 0.55) / 0.45) * 0.12;
        }
        return { y: t > 0.55 ? 0.38 : 1, x: 1, rz: 0 };
      }
      case "pay": { // 付過路費：不捨、雙手遞出銅錢
        const e = env(t, 0.2, 0.2);
        P.head.rotation.x += 0.32 * e;
        P.armL.rotation.x -= 1.05 * e;
        P.armR.rotation.x -= 1.05 * e;
        P.armL.rotation.z += 0.25 * e;
        P.armR.rotation.z -= 0.25 * e;
        if (P.earL) P.earL.rotation.x += 0.35 * e;
        if (P.earR) P.earR.rotation.x += 0.35 * e;
        return { y: 0.72, x: 1, rz: 0.25 * e };
      }
      case "correct": { // 答對：得意、握拳、小跳
        const e = env(t, 0.15, 0.2);
        P.body.rotation.x -= 0.1 * e;
        P.head.rotation.z += 0.16 * e;
        P.armR.rotation.z += 2.3 * e;
        P.armR.rotation.x += Math.sin(el * 14) * 0.15 * e;
        this.lift = bell(clamp01(t / 0.4)) * 0.16;
        return { y: 0.35, x: 1.05, rz: 0 };
      }
      case "wrong": { // 答錯：低頭、搔搔頭
        const e = env(t, 0.15, 0.2);
        P.head.rotation.x += 0.32 * e;
        P.head.rotation.z -= 0.12 * e;
        P.armR.rotation.z += 2.35 * e;
        P.armR.rotation.x -= 0.5 * e;
        P.armR.rotation.y += Math.sin(el * 16) * 0.25 * e;
        if (P.earL) P.earL.rotation.x += 0.4 * e;
        return { y: 0.75, x: 1, rz: -0.2 * e };
      }
      case "wave": { // 完成任務：揮手
        const e = env(t, 0.15, 0.2);
        P.armR.rotation.z += (2.35 + Math.sin(el * 12) * 0.35) * e;
        P.head.rotation.z += 0.1 * e;
        this.lift = bell(clamp01(t / 0.35)) * 0.1;
        return { y: 0.4, x: 1, rz: 0 };
      }
      case "readCard": { // 抽卡：從背包拿出卡片閱讀
        const e = env(t, 0.25, 0.2);
        P.armL.rotation.x -= 1.45 * e;
        P.armR.rotation.x -= 1.45 * e;
        P.armL.rotation.z += 0.35 * e;
        P.armR.rotation.z -= 0.35 * e;
        P.head.rotation.x += 0.16 * e;
        return eyes;
      }
      case "surprised": {
        const e = env(t, 0.1, 0.3);
        this.lift = bell(clamp01(t / 0.45)) * 0.14;
        P.armL.rotation.z -= 0.8 * e;
        P.armR.rotation.z += 0.8 * e;
        if (P.earL) P.earL.rotation.z -= 0.15 * e;
        if (P.earR) P.earR.rotation.z += 0.15 * e;
        return { y: 1.35, x: 1.2, rz: 0 };
      }
      case "sad": { // 受到懲罰：失望垂頭
        const e = env(t, 0.2, 0.2);
        P.head.rotation.x += 0.38 * e;
        P.body.scale.y *= 1 - 0.04 * e;
        if (P.earL) P.earL.rotation.x += 0.5 * e;
        if (P.earR) P.earR.rotation.x += 0.5 * e;
        P.armL.rotation.z += 0.2 * e;
        P.armR.rotation.z -= 0.2 * e;
        return { y: 0.65, x: 1, rz: 0.28 * e };
      }
      case "clap": { // 結算：鼓掌祝賀
        const e = Math.min(1, el / 0.3);
        P.armL.rotation.x -= 1.15 * e;
        P.armR.rotation.x -= 1.15 * e;
        const c = (Math.sin(el * 15) + 1) / 2;
        P.armL.rotation.z += (0.25 + c * 0.35) * e;
        P.armR.rotation.z -= (0.25 + c * 0.35) * e;
        this.lift = Math.abs(Math.sin(el * 3.5)) * 0.04;
        return { y: 0.45, x: 1, rz: 0 };
      }
      case "victory": { // 勝利：舉起獎盃，連續小跳
        const e = Math.min(1, el / 0.3);
        armsUp(e * 0.9);
        this.lift = Math.abs(Math.sin(el * 4.2)) * 0.16;
        P.head.rotation.z += Math.sin(el * 2.1) * 0.08;
        return { y: 0.32, x: 1.05, rz: 0 };
      }
      case "sigh": { // 落敗：嘆氣、無奈
        const e = Math.min(1, el / 0.6);
        const b = (Math.sin(el * 1.2) + 1) / 2;
        P.head.rotation.x += (0.3 + b * 0.12) * e;
        P.body.scale.y *= 1 - 0.035 * b * e;
        if (P.earL) P.earL.rotation.x += 0.45 * e;
        if (P.earR) P.earR.rotation.x += 0.45 * e;
        return { y: 0.6, x: 1, rz: 0.25 * e };
      }
      default:
        return eyes;
    }
  }
}

export { TAU, THREE };
