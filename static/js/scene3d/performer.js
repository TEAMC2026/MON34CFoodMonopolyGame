// V3.0 事件演出：擲骰、抵達店家、購買（地契 + 蓋章）、過路費（銅錢飛行）、獎勵 / 懲罰、
// 抽任務卡 / 事件卡、答對 / 答錯、加倍、變賣、破產、換人、結算頒獎台
// 所有演出都可以被「跳過動畫」立即完成，並直接套用最終狀態
import * as THREE from "three";
import * as P from "./props.js";
import * as T from "./textures.js";
import { rbox, mat, mesh, geo } from "./materials.js";
import { timing, nowSec, ease, Particles, particleTex, textSprite, iconSprite, disposeSprite, arcPoint, hexToRgb } from "./fx.js";
import { sfx } from "../sfx.js";

const V3 = THREE.Vector3;
const DEG_P = Math.PI / 180;
const GOLD = hexToRgb("#e8c46a");
const RED_FAMILY = ["#c9786b", "#c9a24b", "#7f9a84", "#8fa3b8", "#d49a5c", "#efe6d6"];

// 骰子點數 → 讓該面朝上的旋轉（面順序 +x:3, -x:4, +y:1, -y:6, +z:2, -z:5）
const FACE_UP = {
  1: new THREE.Euler(0, 0, 0),
  6: new THREE.Euler(Math.PI, 0, 0),
  3: new THREE.Euler(0, 0, Math.PI / 2),
  4: new THREE.Euler(0, 0, -Math.PI / 2),
  2: new THREE.Euler(-Math.PI / 2, 0, 0),
  5: new THREE.Euler(Math.PI / 2, 0, 0),
};

export class Performer {
  constructor(board) {
    this.b = board;
    this.scene = board.scene;
    this.skipping = false;
    this.waiters = new Set();
    this.transient = new Set();   // 演出用的暫時物件，跳過或結束時一定移除
    this.floatingCard = null;     // 抽出後浮在卡槽上方的卡
    this.podium = null;
    this.fireworkT = 0;
    this.sparkle = new Particles(260, particleTex.star(), { additive: true, gravity: 0.6, drag: 1.2, renderOrder: 8 });
    this.confetti = new Particles(320, particleTex.square(), { gravity: 1.1, drag: 1.6, renderOrder: 8 });
    this.smoke = new Particles(80, particleTex.soft(), { drag: 1.5, fadeIn: 0.1, renderOrder: 7 });
    this.scene.add(this.sparkle.points, this.confetti.points, this.smoke.points);
    this.diceHome = board.dice.position.clone();
    this.diceHomeRot = board.dice.quaternion.clone();
  }

  get tweens() { return this.b.tweens; }
  get cam() { return this.b.director; }

  // ---------------------------------------------------------------- V4.0 事件鏡頭
  /** 鏡頭對準角色 */
  shotToken(id, name, { dist = 2.4, pitch = 30, dy = 0.55, yaw = 0, dur = 0.4 } = {}) {
    const tk = this.b.tokens.get(id);
    if (!tk) return;
    this.cam.cut(() => this.cam.focus(tk.group.position.clone().add(new V3(0, dy, 0)), { dist, pitch, yaw }), { name, dur });
  }

  /** 店家正面方向（世界座標） */
  shopFront(lm) {
    return new V3(Math.sin(lm.rotation.y), 0, Math.cos(lm.rotation.y));
  }

  /**
   * 店家正面鏡頭（抵達店家、選擇購買、購買演出共用）：
   * 鏡頭在棋盤內側、正對店家門面，角色站在店門前「面向鏡頭」，招牌與店面在角色身後上方。
   * 回傳鏡頭位置，供購買演出計算地契位置。
   */
  frontPose(tileIndex, playerId, shift = 0) {
    const tile = this.b.tiles[tileIndex];
    const lm = tile && tile.landmark;
    const tk = this.b.tokens.get(playerId);
    if (!lm || !tk) return null;
    const F = this.shopFront(lm);                  // 店面朝向（朝棋盤內側）
    const S = new V3(F.z, 0, -F.x);                // 沿街方向
    const t = this.b.meta.board[tileIndex];
    const T = new V3(t.col - 4, this.b.tileTop, t.row - 2);   // 格子中心
    const portrait = this.b.portrait;
    // 店門口（招牌正下方）
    const shopFront = lm.position.clone().addScaledVector(F, 0.36);
    const signY = lm.userData.signY ?? 0.5;
    const h = lm.userData.height || 1;
    // 鏡頭正對店門：在棋盤內側、略低於角色頭部的高度，微微仰視
    const pos = T.clone().addScaledVector(F, portrait ? 2.45 : 2.05);
    pos.y = T.y + 0.36;
    const target = shopFront.clone();
    target.y = Math.min(signY + 0.28, h * 0.55 + 0.1);
    target.lerp(new V3(T.x, T.y + 0.5, T.z), 0.25);
    // 購買面板在畫面正下方：主體往上移一些
    target.y -= portrait ? 0.22 : 0.1;
    // 購買演出：鏡頭沿街平移一點，讓角色身旁的地契留在畫面內（直式窄畫面需要）
    if (shift) { pos.addScaledVector(S, shift); target.addScaledVector(S, shift); }
    // 角色站到招牌旁邊（同一格內，只是畫面站位），正面朝向鏡頭；同格其他玩家站到另一側
    const side = portrait ? 0.3 : 0.42;
    const me = S.clone().multiplyScalar(side).addScaledVector(F, 0.12);
    const faceFrom = T.clone().add(me);
    const faceYaw = Math.atan2(pos.x - faceFrom.x, pos.z - faceFrom.z);
    return { pose: this.cam.look(pos, target, portrait ? 48 : 42), faceYaw, camPos: pos, F, S, T, me, side };
  }

  /** 切到店家正面鏡頭，並讓角色轉身面向鏡頭 */
  shotFront(tileIndex, playerId, name = "arrive", dur = 0.45, shift = 0) {
    const fp = this.frontPose(tileIndex, playerId, shift);
    if (!fp) return null;
    if (this.cam.cut(fp.pose, { name, dur })) {
      // 鏡頭會經過中央展示台上方，暫時收起展示台避免穿模
      this.b.hideStageForShot(true);
      this.b.setFace(playerId, fp.faceYaw);
      this.b.setStage(playerId, fp.me);
      // 同一格的其他玩家讓到另一邊，也面向鏡頭
      for (const tk of this.b.tokens.values()) {
        if (tk.id === playerId || tk.tile !== tileIndex || tk.bankrupt) continue;
        const off = fp.S.clone().multiplyScalar(-fp.side).addScaledVector(fp.F, -0.05);
        this.b.setStage(tk.id, off);
        const from = fp.T.clone().add(off);
        this.b.setFace(tk.id, Math.atan2(fp.camPos.x - from.x, fp.camPos.z - from.z));
      }
      // V4.5：隔壁格子靠太近的角色先讓開，抵達與購買畫面都不會被擋住
      const hold = fp.T.clone().add(fp.me).addScaledVector(fp.S, this.b.portrait ? 0.46 : 0.52);
      this.clearAround(playerId, tileIndex, hold, fp.S, fp);
    }
    return fp;
  }

  /**
   * 購買演出時，把靠近地契位置或站在鏡頭與主角之間的其他角色暫時移開（只影響畫面站位，不改變所在格）。
   * 同一格的其他玩家已站在招牌另一側，不需移動。
   */
  clearAround(playerId, tileIndex, holdAt, out, fp) {
    const meta = this.b.meta.board;
    const me = fp.T.clone().add(fp.me);
    for (const tk of this.b.tokens.values()) {
      if (tk.id === playerId || tk.bankrupt || tk.tile === null || tk.tile === tileIndex || tk.podium) continue;
      const p = tk.group.position;
      const dHold = Math.hypot(p.x - holdAt.x, p.z - holdAt.z);
      // 是否在鏡頭與主角之間（鏡頭前方的視線附近）
      const cx = fp.camPos.x - me.x, cz = fp.camPos.z - me.z;
      const len = Math.hypot(cx, cz) || 1;
      const t = ((p.x - me.x) * cx + (p.z - me.z) * cz) / (len * len);
      const lateral = Math.abs((p.x - me.x) * cz - (p.z - me.z) * cx) / len;
      const inSight = t > 0.1 && t < 0.95 && lateral < 0.45;
      if (dHold > 0.7 && !inSight) continue;
      const t2 = meta[tk.tile];
      const c = new V3(t2.col - 4, this.b.tileTop, t2.row - 2);
      // 沿著街道方向往遠離地契（主角）的一側讓開，留在自己的格子內；稍微往後站，不擋鏡頭
      const along = (c.x - holdAt.x) * fp.S.x + (c.z - holdAt.z) * fp.S.z;
      const sign = Math.abs(along) < 0.05 ? (out.dot(fp.S) >= 0 ? 1 : -1) : Math.sign(along);
      this.b.setStage(tk.id, fp.S.clone().multiplyScalar(0.47 * sign).addScaledVector(fp.F, -0.1));
    }
  }

  /** 相容舊介面：抵達店家鏡頭 = 店家正面鏡頭 */
  shotArrive(tileIndex, playerId) {
    const id = playerId ?? this.b.lastState?.current;
    return this.shotFront(tileIndex, id, "arrive");
  }

  podiumCenter() {
    return new V3(0, this.b.floorY + 0.55, 0.1).applyAxisAngle(new V3(0, 1, 0), this.b.azimuth);
  }

  podiumShot(dur = 0.8) {
    this.cam.cut(this.cam.focus(this.podiumCenter(), { dist: this.b.portrait ? 4.6 : 3.7, pitch: 24, fov: 42 }), { name: "podium", dur });
  }

  /** 開場：街道遠景 → 推進到棋盤 → 角色打招呼 → 棋盤全景（約 3 秒） */
  async opening(state) {
    if (!this.b.ambient) return;
    const az = this.b.azimuth;
    const rot = (v) => v.applyAxisAngle(new V3(0, 1, 0), az);
    const far = this.cam.look(rot(new V3(0, 2.2, 13.5)), rot(new V3(0, 1.4, -4)), 46);
    this.cam.cutNow(far, "opening");
    this.b.dirty = true;
    await this.wait(120);
    if (this.skipping) return;
    this.cam.release({ dur: 1.6, easing: ease.inOut });
    await this.wait(1600);
    if (this.skipping) return;
    // 依序介紹角色（大家都在起點時對準起點，否則對準目前玩家）
    const ids = state.players.filter((p) => !p.bankrupt).map((p) => p.id);
    const focusId = state.players[state.current] ? state.current : ids[0];
    const tk = this.b.tokens.get(focusId);
    if (tk) {
      this.cam.cut(this.cam.focus(tk.group.position.clone().add(new V3(0, 0.55, 0)), { dist: 2.3, pitch: 22 }), { name: "intro", dur: 0.4, force: true });
      sfx.sign();
      ids.forEach((id, i) => setTimeout(() => { if (!this.skipping) this.rig(id)?.play("wave", 0.8); }, (i * 200) / timing.scale));
      await this.wait(1250);
      if (this.skipping) return;
    }
    this.cam.release({ dur: 0.4 });
    await this.wait(400);
  }

  setParticleScale(h, fov) {
    for (const s of [this.sparkle, this.confetti, this.smoke]) s.setScale(h, fov);
  }

  update(dt, now) {
    // V4.8 主選單背景：偶爾在夜空放煙火（不出聲）
    if (this.b.attract && this.b.ambientOn()) {
      this.attractFwT = (this.attractFwT ?? 1.5) - dt;
      if (this.attractFwT <= 0) {
        this.attractFwT = (this.b.quality === "low" ? 4.5 : 2.4) + Math.random() * 2;
        this.firework(null, true, true);
      }
    }
    this.sparkle.update(dt);
    this.confetti.update(dt, this.b.env ? this.b.env.wind * 0.2 : 0);
    this.smoke.update(dt);
    // 結算畫面：持續的彩帶與煙火
    if (this.podium && this.b.ambientOn()) {
      this.fireworkT -= dt;
      if (this.fireworkT <= 0) {
        this.fireworkT = this.b.quality === "low" ? 2.2 : 1.1;
        this.firework();
      }
      if (Math.random() < dt * (this.b.quality === "low" ? 4 : 10)) this.confettiAt(new V3((Math.random() - 0.5) * 3, 2.4, (Math.random() - 0.5) * 1.2), 1, 0.5);
    }
  }

  // ---------------------------------------------------------------- 跳過 / 等待
  wait(ms) {
    if (this.skipping) return Promise.resolve();
    return new Promise((resolve) => {
      const w = { resolve, timer: setTimeout(() => { this.waiters.delete(w); resolve(); }, ms / timing.scale) };
      this.waiters.add(w);
    });
  }

  /** 「跳過動畫」：所有補間立即完成、暫時物件移除、角色動作停止 */
  skip() {
    this.skipping = true;
    if (this.openingCleanup) this.openingCleanup();
    for (const w of this.waiters) { clearTimeout(w.timer); w.resolve(); }
    this.waiters.clear();
    this.tweens.finishAll();
    if (!this.podium) {
      for (const tk of this.b.tokens.values()) { tk.rig.stopAction(); tk.rig.clearHold(); }
    }
    this.clearTransient();
    this.sparkle.clear();
    this.smoke.clear();
    // 旗子、招牌、美食模型回到正常狀態（最終持有狀態由 board.update 決定）
    for (const t of this.b.tiles) {
      const lm = t.landmark;
      if (!lm) continue;
      if (lm.userData.flag) lm.userData.flag.scale.set(1, 1, 1);
      if (lm.userData.signMat) lm.userData.signMat.userData.boost = 0;
      if (lm.userData.food) { lm.userData.food.rotation.y = 0; lm.userData.food.scale.setScalar(1.15); }
    }
    this.resetDiceScale();
  }

  resetDiceScale() { this.b.dice.scale.setScalar(1); }

  /** 一串事件播放結束（正常結束或跳過後） */
  endSequence(state) {
    this.skipping = false;
    this.clearTransient();
    if (this.floatingCard && !(state && state.phase === "answer_question")) this.returnCard(true);
  }

  track(obj) { this.transient.add(obj); this.scene.add(obj); return obj; }
  untrack(obj) {
    this.transient.delete(obj);
    if (obj.isSprite) disposeSprite(obj);
    else if (obj.parent) obj.parent.remove(obj);
  }
  clearTransient() { for (const o of [...this.transient]) this.untrack(o); }

  // ---------------------------------------------------------------- 小工具
  tokenPos(id, dy = 0) {
    const tk = this.b.tokens.get(id);
    return tk ? tk.group.position.clone().add(new V3(0, dy, 0)) : new V3(0, 1, 0);
  }
  /** 中央操作台上的銅錢堆（銀行）位置 */
  bankPos() { return this.b.stage.localToWorld(new V3(-1.1, this.b.stageTop + 0.1, 0.35)); }
  deedPos() { return this.b.stage.localToWorld(new V3(0.72, this.b.stageTop + 0.1, 0.3)); }
  rig(id) { return this.b.tokens.get(id)?.rig; }

  /** 浮在物件上方、會往上飄並淡出的文字 / 圖示 */
  popSprite(sprite, at, { dur = 1.4, rise = 0.35, delay = 0 } = {}) {
    this.track(sprite);
    sprite.position.copy(at);
    const base = sprite.scale.clone();
    sprite.scale.set(0.001, 0.001, 1);
    return this.tweens.add({
      dur, delay,
      update: (e, t) => {
        const pop = t < 0.18 ? ease.back(t / 0.18) : 1;
        sprite.scale.set(base.x * pop, base.y * pop, 1);
        sprite.position.y = at.y + rise * ease.out(t);
        sprite.material.opacity = t > 0.75 ? 1 - (t - 0.75) / 0.25 : 1;
      },
      done: () => this.untrack(sprite),
    }).promise;
  }

  moneyText(id, delta) {
    const s = textSprite(`${delta >= 0 ? "+" : "−"}$${Math.abs(delta).toLocaleString("en-US")}`, { color: delta >= 0 ? "#3f7a4d" : "#7f4136", size: 0.34 });
    return this.popSprite(s, this.tokenPos(id, 1.45), { dur: 1.6, rise: 0.4 });
  }

  burst(at, n = 18, color = GOLD, speed = 1.2) {
    const k = this.b.quality === "low" ? 0.5 : 1;
    for (let i = 0; i < n * k; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random() * 0.8 + 0.2;
      this.sparkle.emit({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * speed * u, vy: speed * (0.6 + Math.random()), vz: Math.sin(a) * speed * u, life: 0.7 + Math.random() * 0.5, size: 0.12 + Math.random() * 0.08, color });
    }
  }

  puff(at, n = 10) {
    for (let i = 0; i < n; i++) {
      this.smoke.emit({ x: at.x + (Math.random() - 0.5) * 0.2, y: at.y, z: at.z + (Math.random() - 0.5) * 0.2, vx: (Math.random() - 0.5) * 0.4, vy: 0.25 + Math.random() * 0.2, vz: (Math.random() - 0.5) * 0.4, life: 0.9 + Math.random() * 0.4, size: 0.18, grow: 1.5, alpha: 0.55, color: [0.6, 0.62, 0.66] });
    }
  }

  steamBurst(at, n = 12) {
    const env = this.b.env;
    if (!env) return;
    for (let i = 0; i < n; i++) env.steam.emit({ x: at.x + (Math.random() - 0.5) * 0.15, y: at.y, z: at.z + (Math.random() - 0.5) * 0.15, vx: 0, vy: 0.4 + Math.random() * 0.25, vz: 0, life: 1.3, size: 0.14, grow: 2, alpha: 0.45, color: [1, 1, 1] });
  }

  confettiAt(at, n = 60, spread = 1.4) {
    const k = this.b.quality === "low" ? 0.4 : 1;
    for (let i = 0; i < n * k; i++) {
      const c = hexToRgb(RED_FAMILY[Math.floor(Math.random() * RED_FAMILY.length)]);
      this.confetti.emit({ x: at.x + (Math.random() - 0.5) * spread, y: at.y, z: at.z + (Math.random() - 0.5) * spread * 0.6, vx: (Math.random() - 0.5) * 1.6, vy: 0.5 + Math.random() * 1.8, vz: (Math.random() - 0.5) * 1.2, life: 2.2 + Math.random(), size: 0.07 + Math.random() * 0.04, color: c });
    }
  }

  /**
   * 煙火。at 省略時：一般放在棋盤後方；aroundCamera 時放在鏡頭看得到的夜空（主選單 / 開場用）。
   */
  firework(at = null, silent = false, aroundCamera = false) {
    if (!at && aroundCamera) {
      const cam = this.b.camera.position;
      const t = this.b.camTarget || new V3(0, 0, 0);
      const dir = new V3(t.x - cam.x, 0, t.z - cam.z).normalize();
      const side = new V3(dir.z, 0, -dir.x);
      at = new V3(t.x, 0, t.z).addScaledVector(dir, 3 + Math.random() * 4).addScaledVector(side, (Math.random() - 0.5) * 9);
      at.y = 3.4 + Math.random() * 2.2;
    }
    at = at || new V3((Math.random() - 0.5) * 7, 3.2 + Math.random() * 1.4, -2.5 - Math.random() * 1.5);
    const col = hexToRgb(RED_FAMILY[Math.floor(Math.random() * 4)]);
    const n = this.b.quality === "low" ? 24 : 50;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1);
      const sp = 1.6 + Math.random() * 0.4;
      this.sparkle.emit({ x: at.x, y: at.y, z: at.z, vx: Math.sin(b) * Math.cos(a) * sp, vy: Math.cos(b) * sp, vz: Math.sin(b) * Math.sin(a) * sp, life: 1.1 + Math.random() * 0.4, size: 0.16, color: col });
    }
    if (this.b.ambientOn() && !silent) sfx.pop();
  }

  /** 落地衝擊波（金色光圈向外擴散） */
  shockwave(at, color = 0xf2cf7a, size = 1) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.4, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(at);
    ring.position.y += 0.03;
    ring.renderOrder = 5;
    this.track(ring);
    this.tweens.add({
      dur: 0.75, easing: ease.out,
      update: (e) => { ring.scale.setScalar(1 + e * 4.2 * size); ring.material.opacity = 0.85 * (1 - e); },
      done: () => { this.untrack(ring); ring.geometry.dispose(); ring.material.dispose(); },
    });
  }

  /**
   * V4.8 新遊戲的開場大片（約 8 秒，可跳過）：
   * 夜空俯瞰府城 → 盤旋俯衝到起點（煙火）→ 角色一個個從天而降（衝擊波、名牌）→ 一起歡呼 → 回到遊戲鏡頭。
   */
  async grandOpening(state) {
    if (!this.b.ambient) return this.opening(state);
    const b = this.b;
    const players = state.players.filter((p) => !p.bankrupt);
    const tks = players.map((p) => ({ p, tk: b.tokens.get(p.id) })).filter((x) => x.tk);
    if (!tks.length) return this.opening(state);
    // 角色先藏起來，等一下從天而降
    // 開場從黃昏的府城開始（接續首頁），角色落地後天亮出發
    const env = b.env;
    const prevMode = env.mode;
    env.setMode("dusk");
    let restored = false;
    const restoreLight = (smooth) => {
      if (restored) return;
      restored = true;
      env.setMode(prevMode);
      if (smooth) env.transitionFrom("dusk", 2.6); else env.blend = null;
    };
    const bases = new Map();
    for (const { tk } of tks) { bases.set(tk.id, tk.pos.clone()); tk.introHidden = true; tk.group.visible = false; }
    this.openingCleanup = () => {
      for (const { tk } of tks) {
        tk.introHidden = false;
        tk.group.visible = !tk.bankrupt;
        tk.scripted = false;
        if (bases.has(tk.id)) tk.pos.copy(bases.get(tk.id));
      }
      restoreLight(false);
      this.openingCleanup = null;
    };
    try {
      const az = b.azimuth;
      const start = bases.get(tks[0].tk.id).clone();
      const startT = start.clone().add(new V3(0, 0.45, 0));
      // 1) 夜空俯瞰 → 盤旋俯衝（3.6 秒）
      const pos = new V3(), tgt = new V3();
      const fly = (e) => {
        const ang = az + 2.3 * (1 - e) + 0.05;
        const r = 17 - 11.2 * e;
        const h = 12.5 - 9.6 * Math.pow(e, 0.85);
        const c = new V3(0, 0, 0).lerp(start, e * e);
        pos.set(c.x + Math.sin(ang) * r, h, c.z + Math.cos(ang) * r);
        tgt.copy(new V3(0, 0.2, 0)).lerp(startT, e * e);
        return this.cam.look(pos, tgt, 52 - 12 * e);
      };
      this.cam.cutNow(fly(0), "opening");
      b.dirty = true;
      sfx.sign();
      [0.35, 1.0, 1.6, 2.3, 2.9].forEach((t, i) => setTimeout(() => { if (!this.skipping) this.firework(null, i % 2 === 1, true); }, (t * 1000) / timing.scale));
      await this.tweens.add({
        dur: 3.6, easing: ease.inOut,
        update: (e) => { this.cam.cutNow(fly(e), "opening"); },
      }).promise;
      if (this.skipping) return;
      // 2) 角色從天而降：鏡頭拉近起點
      this.cam.cut(this.cam.focus(startT.clone().add(new V3(0, 0.15, 0)), { dist: this.b.portrait ? 3.8 : 3.1, pitch: 20, fov: 42 }), { name: "intro", dur: 0.6, force: true });
      await this.wait(450);
      if (this.skipping) return;
      const camYaw = Math.atan2(this.b.camera.position.x - start.x, this.b.camera.position.z - start.z);
      for (let i = 0; i < tks.length; i++) {
        if (this.skipping) return;
        await this.dropToken(tks[i].tk, tks[i].p, bases.get(tks[i].tk.id), camYaw);
        await this.wait(140);
      }
      if (this.skipping) return;
      // 3) 天亮出發：光線由黃昏過渡到遊戲時段；一起歡呼、彩帶
      restoreLight(true);
      this.confettiAt(start.clone().add(new V3(0, 1.7, 0)), 80, 1.4);
      sfx.fanfare();
      for (const { tk } of tks) tk.rig.play("cheer");
      this.firework(null, true, true);
      await this.wait(1300);
      if (this.skipping) return;
      // 4) 回到遊戲鏡頭
      this.cam.release({ dur: 0.9 });
      await this.wait(900);
    } finally {
      if (this.openingCleanup) this.openingCleanup();
    }
  }

  /** 一個角色從天而降：加速落下 → 落地壓縮彈跳、金色衝擊波、塵土、名牌 */
  async dropToken(tk, p, base, faceYaw) {
    const top = base.clone().add(new V3(0, 4.2, 0));
    tk.scripted = true;
    tk.introHidden = false;
    tk.group.visible = true;
    tk.pos.copy(top);
    tk.yaw = tk.targetYaw = faceYaw;
    sfx.card();
    await this.tweens.add({
      dur: 0.5, easing: ease.in,
      update: (e) => { tk.pos.lerpVectors(top, base, e); },
      done: () => { tk.pos.copy(base); tk.scripted = false; },
    }).promise;
    if (this.skipping) return;
    tk.bounceT = nowSec();
    this.shockwave(base, 0xf2cf7a, 1);
    this.puff(base.clone().add(new V3(0, 0.05, 0)), 12);
    this.burst(base.clone().add(new V3(0, 0.25, 0)), 14, GOLD, 0.9);
    sfx.stamp();
    tk.rig.play("wave", 0.9);
    const ci = p.character_info || {};
    const name = textSprite(`${p.id + 1}  ${p.name}`, { color: ci.color || "#7f4136", size: 0.36 });
    this.popSprite(name, base.clone().add(new V3(0, 1.2, 0)), { dur: 1.8, rise: 0.25 });
    await this.wait(330);
  }

  /** 銅錢沿短弧線飛行 */
  coinFlight(from, to, { n = 4, gap = 0.09, dur = 0.65, height = 0.7 } = {}) {
    const list = [];
    for (let i = 0; i < n; i++) {
      const c = P.makeCoin(i % 2 === 1);
      c.scale.setScalar(1.3);
      this.track(c);
      c.position.copy(from);
      c.visible = false;
      const spin = 6 + Math.random() * 4;
      const tw = this.tweens.add({
        dur, delay: i * gap, easing: ease.inOut,
        update: (e, t) => {
          c.visible = true;
          arcPoint(from, to, height, e, c.position);
          c.rotation.set(t * spin, t * spin * 0.6, 0.4);
        },
        done: () => {
          this.untrack(c);
          if (!this.skipping) { sfx.coin(); this.burst(to, 4, GOLD, 0.6); }
        },
      });
      list.push(tw.promise);
    }
    return Promise.all(list);
  }

  /** 平面卡片（地契卡 / 文字卡）網格 */
  deedCard() {
    const g = new THREE.Group();
    const face = new THREE.Mesh(geo("deedCardFace", () => new THREE.PlaneGeometry(0.34, 0.44)), new THREE.MeshStandardMaterial({ map: T.deedTexture(), roughness: 0.9, side: THREE.DoubleSide }));
    const back = new THREE.Mesh(geo("deedCardBack", () => new THREE.PlaneGeometry(0.34, 0.44)), new THREE.MeshStandardMaterial({ color: "#a65a4b", roughness: 0.9 }));
    back.rotation.y = Math.PI;
    back.position.z = -0.002;
    g.add(face, back);
    return g;
  }

  /** 讓物件面向鏡頭 */
  faceCamera(obj) {
    const cam = this.b.camera.position;
    obj.lookAt(cam.x, obj.position.y + (cam.y - obj.position.y) * 0.35, cam.z);
  }

  // ---------------------------------------------------------------- 事件入口
  /** ev：伺服器事件；ctx：{state(播放中的暫時狀態), next(最新狀态), covered(是否已由其他事件演出)} */
  async perform(ev, ctx = {}) {
    if (this.skipping) return;
    switch (ev.type) {
      case "dice": return this.rollDice(ev.value);
      case "land": return this.arrive(ev, ctx);
      case "money": return ctx.covered ? null : this.moneyChange(ev);
      case "coins": return this.payToll(ev, ctx);
      case "toll_info": return this.tollInfo(ev, ctx);
      case "buy": return this.buyStore(ev, ctx);
      case "task_card": return this.drawCard("task", ev.player ?? ctx.state?.current);
      case "event_card": return this.drawCard("event", ev.player ?? ctx.state?.current);
      case "answer": return this.answer(ev);
      case "boost": return this.boost(ev);
      case "sell": return this.sell(ev);
      case "bankrupt": return this.bankrupt(ev);
      case "turn": return this.turn(ev);
      case "game_over": return this.gameOver(ctx.next);
      default: return null;
    }
  }

  // ---------------------------------------------------------------- 擲骰：空中旋轉、彈跳、停在對應點數、放大亮光
  async rollDice(value) {
    const d = this.b.dice;
    const home = this.diceHome;
    const yaw = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), Math.random() * Math.PI * 2);
    const qf = yaw.multiply(new THREE.Quaternion().setFromEuler(FACE_UP[value] || FACE_UP[1]));
    const axis = new V3(Math.random() - 0.5, 0.4, Math.random() - 0.5).normalize();
    const spins = Math.PI * 2 * (4 + Math.random() * 1.5); // V4.4：多轉幾圈，看得出在翻滾
    const qs = new THREE.Quaternion();
    const dw = new V3();
    d.getWorldPosition(dw);
    // V4.4：先讓鏡頭到位，再開始擲骰（避免鏡頭還在移動時骰子已經落地）
    this.cam.cut(this.cam.focus(dw.add(new V3(0, 0.38, 0)), { dist: 2.9, pitch: 36 }), { name: "dice", dur: 0.35 });
    const big = 1.25; // 擲骰時骰子放大一點，比較看得清楚
    // 1) 搖骰：骰子浮起、在空中快速搖晃
    const lift = home.clone().add(new V3(0, 0.32, 0));
    const shakeQ = new THREE.Quaternion();
    await this.tweens.add({
      dur: 0.55,
      update: (e, t) => {
        d.position.lerpVectors(home, lift, ease.out(Math.min(1, t / 0.35)));
        d.position.x += Math.sin(t * 46) * 0.035;
        d.position.z += Math.cos(t * 39) * 0.02;
        shakeQ.setFromEuler(new THREE.Euler(Math.sin(t * 31) * 0.9, t * 9, Math.cos(t * 27) * 0.9));
        d.quaternion.copy(shakeQ);
        d.scale.setScalar(1 + (big - 1) * Math.min(1, t / 0.3));
      },
    }).promise;
    if (this.skipping) { d.position.copy(home); d.quaternion.copy(qf); d.scale.setScalar(1); return; }
    sfx.card();
    // 2) 擲出：拋高、翻滾、彈跳三次後停在對應點數
    const start = d.position.clone();
    const end = home.clone().add(new V3((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.16));
    const q0 = d.quaternion.clone();
    const bounces = [[0, 0.5, 0.62], [0.5, 0.75, 0.26], [0.75, 0.9, 0.1], [0.9, 1, 0.03]];
    let lastB = 0;
    await this.tweens.add({
      dur: 1.45,
      update: (e, t) => {
        const k = ease.out(t);
        d.position.lerpVectors(start, end, k);
        let h = 0;
        for (let i = 0; i < bounces.length; i++) {
          const [a, b, hh] = bounces[i];
          if (t >= a && t < b) {
            const u = (t - a) / (b - a);
            // 第一段從手中高度出發
            h = i === 0 ? (start.y - home.y) * (1 - u) + Math.sin(u * Math.PI) * hh : Math.sin(u * Math.PI) * hh;
            if (i > lastB) { lastB = i; if (!this.skipping && i < 3) sfx.dice(); }
            break;
          }
        }
        d.position.y = home.y + h;
        qs.setFromAxisAngle(axis, spins * (1 - ease.out(Math.min(1, t / 0.92))));
        d.quaternion.copy(qf).multiply(qs);
        if (t < 0.08) d.quaternion.slerp(q0, 1 - t / 0.08);
        d.scale.setScalar(big);
      },
      done: () => { d.position.copy(end); d.position.y = home.y; d.quaternion.copy(qf); if (!this.skipping) sfx.dice(); },
    }).promise;
    if (this.skipping) { d.scale.setScalar(1); return; }
    // 停止時輕微晃動 + 點數放大亮光
    const world = new V3();
    d.getWorldPosition(world);
    this.burst(world.clone().add(new V3(0, 0.2, 0)), 14);
    const num = textSprite(String(value), { color: "#a33f33", size: 0.36 });
    this.popSprite(num, world.clone().add(new V3(0, 0.45, 0)), { dur: 1.1, rise: 0.25 });
    await this.tweens.add({
      dur: 0.35,
      update: (e, t) => { const s = 1.25 + Math.sin(t * Math.PI) * 0.35 - 0.25 * t; d.scale.setScalar(s); },
      done: () => d.scale.setScalar(1),
    }).promise;
    this.cam.release();
  }

  // ---------------------------------------------------------------- 事件一：抵達美食店面
  async arrive(ev, ctx) {
    const t = this.b.meta.board[ev.tile];
    const tile = this.b.tiles[ev.tile];
    const r = this.rig(ev.player);
    const head = this.tokenPos(ev.player, 1.45);
    if (t.type === "store") {
      this.shotFront(ev.tile, ev.player, "arrive");
      r?.play("sniff"); // 面向鏡頭：開心跳起、聞到香氣
      sfx.sign();
      const lm = tile.landmark;
      if (lm) {
        // 招牌亮起暖白色燈光
        const sm = lm.userData.signMat;
        this.tweens.add({ dur: 1.4, update: (e, k) => { sm.userData.boost = Math.sin(k * Math.PI) * 1.4; }, done: () => { sm.userData.boost = 0; } });
        // 蒸氣與美食圖示
        const food = lm.userData.food;
        if (food) {
          const wp = new V3();
          food.getWorldPosition(wp);
          this.steamBurst(wp.add(new V3(0, 0.12, 0)), 14);
          this.tweens.add({ dur: 1.2, update: (e, k) => { food.rotation.y = k * Math.PI * 2; food.scale.setScalar(1.15 * (1 + Math.sin(k * Math.PI) * 0.35)); }, done: () => { food.rotation.y = 0; food.scale.setScalar(1.15); } });
        }
      }
      this.popSprite(iconSprite("food", { size: 0.42 }), head, { dur: 1.3, rise: 0.15 });
      await this.wait(1200);
      return;
    }
    if (t.type === "task" || t.type === "event") {
      r?.play("hop");
      this.popSprite(iconSprite(t.type === "task" ? "question" : "exclaim", { size: 0.38, color: t.type === "task" ? "#6f8b74" : "#a65a4b" }), head, { dur: 0.9, rise: 0.12 });
      await this.wait(550);
      return;
    }
    r?.play("hop");
    await this.wait(350);
  }

  tollInfo(ev, ctx) {
    const lm = this.b.tiles[ev.tile].landmark;
    const owner = ctx.state?.players?.[ev.owner];
    if (!lm || !owner) return this.wait(600);
    const at = lm.position.clone().add(new V3(0, (lm.userData.height || 1) + 0.45, 0));
    this.cam.cut(this.cam.focus(lm.position.clone().add(new V3(0, (lm.userData.height || 1) * 0.7, 0)), { dist: 3.0, pitch: 26 }), { name: "toll" });
    const card = this.deedCard();
    card.scale.setScalar(0.001);
    this.track(card);
    card.position.copy(at);
    this.faceCamera(card);
    const label = textSprite(`過路費 $${ev.toll}`, { color: owner.character_info.color, size: 0.26 });
    this.popSprite(label, at.clone().add(new V3(0, 0.38, 0)), { dur: 1.5, rise: 0.05 });
    return this.tweens.add({
      dur: 1.5,
      update: (e, t) => {
        const s = t < 0.2 ? ease.back(t / 0.2) : t > 0.85 ? 1 - (t - 0.85) / 0.15 : 1;
        card.scale.setScalar(Math.max(0.001, s));
        card.position.y = at.y + Math.sin(t * Math.PI * 2) * 0.03;
      },
      done: () => this.untrack(card),
    }).promise;
  }

  // ---------------------------------------------------------------- 事件二：購買店家（地契翻轉飛行 + 蓋章 + 所有權標記）
  async buyStore(ev, ctx) {
    const r = this.rig(ev.player);
    const tile = this.b.tiles[ev.tile];
    const lm = tile.landmark;
    const owner = ctx.state?.players?.[ev.player];
    const color = owner ? owner.character_info.color : "#c9a24b";
    const start = this.deedPos();
    const front = this.tokenPos(ev.player, 0.42); // 角色身體中段高度（地契放在身旁，不擋臉）
    if (lm && lm.userData.flag) lm.userData.flag.scale.set(1, 0.01, 1); // 蓋章後才升旗
    // 正面鏡頭：角色面向鏡頭蓋章，地契停在角色身旁（不擋住臉）
    const fp = this.shotFront(ev.tile, ev.player, "buy", 0.45, this.b.portrait ? 0.3 : 0.1);
    const camPos = fp ? fp.camPos : this.b.camera.position.clone();
    const toCam = new V3(camPos.x - front.x, 0, camPos.z - front.z).normalize();
    // V4.3：地契停在角色「外側」（遠離招牌與其他玩家的那一側），只往鏡頭方向靠一點，不再擋住角色
    const out = fp ? fp.S.clone() : new V3(toCam.z, 0, -toCam.x);
    const lateral = fp ? (this.b.portrait ? 0.46 : 0.52) : 0.6;
    const holdAt = front.clone().addScaledVector(toCam, 0.06).addScaledVector(out, lateral);
    const holdScale = 0.9;
    // V4.5：旁邊格子的角色站得太近時（會擋住地契或被地契擋住），暫時讓到自己格子的另一側
    if (fp) this.clearAround(ev.player, ev.tile, holdAt, out, fp);
    // 地契從角色外側的上方落下（不再從鏡頭後方的操作台飛過角色前面）
    const from = fp ? holdAt.clone().addScaledVector(out, 0.25).add(new V3(0, 0.95, 0)) : start;
    const card = this.deedCard();
    this.track(card);
    card.position.copy(from);
    card.rotation.set(-Math.PI / 2, 0, 0);
    sfx.card();
    // 地契翻轉落到角色身旁
    await this.tweens.add({
      dur: 0.85, easing: ease.inOut,
      update: (e, t) => {
        arcPoint(from, holdAt, fp ? 0.15 : 0.9, e, card.position);
        this.faceCamera(card);
        card.rotateY((1 - e) * Math.PI * 2);
        card.scale.setScalar(0.6 + e * (holdScale - 0.6));
      },
    }).promise;
    if (this.skipping) return;
    // 角色蓋章
    r?.play("stamp");
    const seal = P.makeSealStamp();
    seal.scale.setScalar(1.2);
    r?.hold(seal, "R");
    await this.wait(700);
    if (this.skipping) return;
    sfx.stamp();
    const stamp = iconSprite("sold", { size: 0.3 });
    this.popSprite(stamp, holdAt.clone().add(new V3(0, 0.02, 0)).add(toCam.clone().multiplyScalar(0.04)), { dur: 1.2, rise: 0.02 });
    this.burst(holdAt.clone().addScaledVector(out, 0.08), 14, GOLD, 0.6);
    r?.clearHold();
    // 店家招牌亮起、插上持有者旗子
    if (lm) {
      const flag = lm.userData.flag;
      if (flag) {
        flag.visible = true;
        flag.userData.flagMat.color.set(color);
        this.tweens.add({ dur: 0.6, easing: ease.back, update: (e) => flag.scale.set(1, Math.max(0.01, e), 1), done: () => flag.scale.set(1, 1, 1) });
      }
      const sm = lm.userData.signMat;
      sm.userData.owned = true;
      this.tweens.add({ dur: 1.2, update: (e, k) => { sm.userData.boost = Math.sin(k * Math.PI) * 1.6; }, done: () => { sm.userData.boost = 0; } });
      // 光點出現在招牌上方，往上散開（不飄到角色前面）
      const sy = lm.userData.signY ?? (lm.userData.height || 1) * 0.6;
      const sp = lm.position.clone().add(new V3(0, sy + 0.15, 0));
      if (fp) sp.addScaledVector(fp.F, 0.15);
      this.burst(sp, 12, GOLD, 0.7);
    }
    await this.wait(550);
    if (this.skipping) return;
    // 地契縮小飛入玩家持有欄（介面上的玩家面板）
    const screen = this.b.screenPos(card.position);
    await this.tweens.add({ dur: 0.35, update: (e) => card.scale.setScalar(holdScale * (1 - e) + 0.001), done: () => this.untrack(card) }).promise;
    this.b.emitUi({ type: "fly", kind: "deed", player: ev.player, x: screen.x, y: screen.y });
    await this.wait(250);
  }

  // ---------------------------------------------------------------- 支付過路費：銅錢從付款玩家飛向店家持有者
  async payToll(ev) {
    const payer = this.rig(ev.source);
    const recv = this.rig(ev.target);
    {
      const a = this.tokenPos(ev.source, 0.6), b = this.tokenPos(ev.target, 0.6);
      const sep = a.distanceTo(b);
      this.cam.cut(this.cam.focus(a.clone().lerp(b, 0.5), { dist: Math.min(7.5, Math.max(2.6, sep * 1.2)), pitch: 38 }), { name: "toll" });
    }
    payer?.play("pay");
    const coin = P.makeCoin();
    coin.scale.setScalar(1.6);
    payer?.hold(coin, "R");
    await this.wait(350);
    if (this.skipping) return;
    payer?.clearHold();
    const from = this.tokenPos(ev.source, 0.6);
    const to = this.tokenPos(ev.target, 0.7);
    this.moneyText(ev.source, -ev.amount);
    await this.coinFlight(from, to, { n: Math.min(6, 2 + Math.floor(ev.amount / 100)), height: Math.min(1.6, 0.6 + from.distanceTo(to) * 0.15), dur: 0.75 });
    if (this.skipping) return;
    recv?.play("cheer");
    this.burst(to, 20);
    this.moneyText(ev.target, ev.amount);
    const s = this.b.screenPos(to);
    this.b.emitUi({ type: "fly", kind: "coin", player: ev.target, x: s.x, y: s.y });
    await this.wait(500);
  }

  // ---------------------------------------------------------------- 獲得獎勵 / 受到懲罰（與銀行之間）
  async moneyChange(ev) {
    const r = this.rig(ev.player);
    this.shotToken(ev.player, "money", { dist: 2.6, pitch: 32 });
    const me = this.tokenPos(ev.player, 0.7);
    const bank = this.bankPos();
    if (ev.delta > 0) {
      this.coinFlight(bank, me, { n: Math.min(5, 2 + Math.floor(ev.delta / 150)), height: 1.0, dur: 0.6 });
      await this.wait(450);
      if (this.skipping) return;
      r?.play("cheer");
      const coin = P.makeCoin();
      coin.scale.setScalar(1.6);
      r?.hold(coin, "R");
      sfx.coins(3);
      this.burst(me.clone().add(new V3(0, 0.4, 0)), 22);
      this.moneyText(ev.player, ev.delta);
      const s = this.b.screenPos(me);
      this.b.emitUi({ type: "fly", kind: "coin", player: ev.player, x: s.x, y: s.y });
      await this.wait(800);
      r?.clearHold();
    } else if (ev.delta < 0) {
      r?.play("sad");
      sfx.bad();
      this.puff(me.clone().add(new V3(0, 0.5, 0)));
      this.popSprite(iconSprite("down", { size: 0.32 }), this.tokenPos(ev.player, 1.45), { dur: 1.0, rise: -0.2 });
      this.moneyText(ev.player, ev.delta);
      await this.coinFlight(me, bank, { n: Math.min(5, 2 + Math.floor(-ev.delta / 150)), height: 0.8, dur: 0.6 });
      await this.wait(300);
    }
  }

  // ---------------------------------------------------------------- 事件三：抽任務卡 / 事件卡（從卡槽滑出、翻面、放大朝向玩家）
  async drawCard(kind, player) {
    this.returnCard(true);
    const deck = kind === "task" ? this.b.taskDeck : this.b.eventDeck;
    const r = this.rig(player);
    r?.play("readCard", 1.4);
    const card = P.makeCard(kind);
    const start = new V3();
    deck.getWorldPosition(start);
    start.y += 0.2;
    const hover = start.clone().add(new V3(0, 0.95, 0.15));
    this.scene.add(card);
    this.floatingCard = { card, kind, start, hover };
    card.position.copy(start);
    // 特寫：鏡頭正對卡片
    {
      const az = this.b.defYaw ?? this.b.azimuth, p = 20 * DEG_P, dist = 1.85 * (this.b.portrait ? 1.2 : 1);
      const pos = hover.clone().add(new V3(Math.sin(az) * Math.cos(p) * dist, Math.sin(p) * dist, Math.cos(az) * Math.cos(p) * dist));
      this.cam.cut(this.cam.look(pos, hover.clone().add(new V3(0, -0.05, 0)), 40), { name: "card" });
    }
    sfx.card();
    await this.tweens.add({
      dur: 0.35, easing: ease.out,
      update: (e) => { card.position.y = start.y + e * 0.25; card.scale.setScalar(1.3); },
    }).promise;
    await this.tweens.add({
      dur: 0.55, easing: ease.inOut,
      update: (e) => {
        card.position.lerpVectors(start.clone().add(new V3(0, 0.25, 0)), hover, e);
        card.scale.setScalar(1.3 + e * 1.2);
        // 翻面並正面朝向玩家
        const cam = this.b.camera.position;
        card.lookAt(cam.x, cam.y, cam.z);
        card.rotateX(Math.PI / 2);
        card.rotateZ((1 - e) * Math.PI);
      },
    }).promise;
    if (this.skipping) return;
    this.burst(hover, 18, kind === "task" ? hexToRgb("#cfe0c8") : GOLD, 0.9);
    if (kind === "event") { r?.play("surprised"); sfx.good(); }
    await this.wait(350);
  }

  /** 卡片縮小回到牌堆 */
  returnCard(instant = false) {
    const fc = this.floatingCard;
    if (!fc) return Promise.resolve();
    this.floatingCard = null;
    const { card, start } = fc;
    if (instant || this.skipping) {
      this.scene.remove(card);
      return Promise.resolve();
    }
    const from = card.position.clone();
    const s0 = card.scale.x;
    return this.tweens.add({
      dur: 0.45, easing: ease.inOut,
      update: (e) => { card.position.lerpVectors(from, start, e); card.scale.setScalar(s0 * (1 - e) + 0.3 * e); },
      done: () => this.scene.remove(card),
    }).promise;
  }

  async answer(ev) {
    const r = this.rig(ev.player);
    this.shotToken(ev.player, "answer", { dist: 2.4, pitch: 26 });
    const head = this.tokenPos(ev.player, 1.45);
    if (ev.correct) {
      r?.play("correct");
      sfx.good();
      this.burst(head, 26);
      if (this.floatingCard) this.popSprite(iconSprite("stamp", { size: 0.5 }), this.floatingCard.hover.clone().add(new V3(0, 0, 0.1)), { dur: 1.2, rise: 0 });
      else this.popSprite(iconSprite("stamp", { size: 0.42 }), head, { dur: 1.2, rise: 0.1 });
      await this.wait(1000);
      if (this.skipping) return;
      r?.play("wave", 0.8);
    } else {
      r?.play("wrong");
      sfx.bad();
      this.popSprite(iconSprite("sweat", { size: 0.38 }), head, { dur: 1.3, rise: 0.1 });
      this.puff(head.clone().add(new V3(0, -0.3, 0)), 6);
      await this.wait(900);
    }
    await this.returnCard();
  }

  async boost(ev) {
    const lm = this.b.tiles[ev.tile].landmark;
    if (!lm) return this.wait(400);
    const at = lm.position.clone().add(new V3(0, (lm.userData.height || 1) + 0.3, 0));
    this.cam.cut(this.cam.focus(lm.position.clone().add(new V3(0, (lm.userData.height || 1) * 0.7, 0)), { dist: 3.0, pitch: 26 }), { name: "boost" });
    sfx.sign();
    this.burst(at, 20);
    const sm = lm.userData.signMat;
    this.tweens.add({ dur: 1.2, update: (e, k) => { sm.userData.boost = Math.sin(k * Math.PI * 2) * 1.2; }, done: () => { sm.userData.boost = 0; } });
    await this.popSprite(iconSprite("x2", { size: 0.5 }), at, { dur: 1.3, rise: 0.2 });
  }

  async sell(ev) {
    const lm = this.b.tiles[ev.tile].landmark;
    if (lm && lm.userData.flag) {
      const flag = lm.userData.flag;
      lm.userData.signMat.userData.owned = false;
      this.puff(lm.position.clone().add(new V3(0, (lm.userData.height || 1), 0)), 8);
      await this.tweens.add({ dur: 0.5, update: (e) => flag.scale.set(1, Math.max(0.01, 1 - e), 1), done: () => { flag.visible = false; flag.scale.set(1, 1, 1); } }).promise;
    }
  }

  async bankrupt(ev) {
    const r = this.rig(ev.player);
    this.shotToken(ev.player, "bankrupt", { dist: 2.4, pitch: 28 });
    r?.play("sad", 1.6);
    sfx.bad();
    this.popSprite(iconSprite("cloud", { size: 0.5 }), this.tokenPos(ev.player, 1.5), { dur: 1.7, rise: 0 });
    for (const i of ev.released || []) {
      const lm = this.b.tiles[i].landmark;
      if (lm && lm.userData.flag) { lm.userData.flag.visible = false; lm.userData.signMat.userData.owned = false; }
    }
    await this.wait(1500);
  }

  async turn(ev) {
    this.rig(ev.player)?.play("hop");
    await this.wait(200);
  }

  // ---------------------------------------------------------------- 結算：頒獎台、王冠、獎盃、彩帶、煙火
  async gameOver(state) {
    if (!state || !state.results) return;
    // 鏡頭從棋盤拉遠 → 轉向中央頒獎台
    const def = this.b.defPose;
    if (def) {
      const dist = def.pos.distanceTo(def.target) * 1.25;
      this.cam.cut(this.cam.focus(new V3(0, 0.3, 0), { dist, pitch: 52 }), { name: "pullback", dur: 0.9 });
      await this.wait(900);
      if (this.skipping) { this.setPodium(state, false); return; }
    }
    sfx.fanfare();
    this.setPodium(state, true);
    this.podiumShot(0.9);
    await this.wait(2600);
  }

  buildPodium() {
    const g = new THREE.Group();
    g.name = "podium";
    const top = this.b.floorY;
    const blocks = [
      { rank: 2, x: -0.75, h: 0.32, col: "#c9ccd0" },
      { rank: 1, x: 0, h: 0.5, col: "#d8b45a" },
      { rank: 3, x: 0.75, h: 0.2, col: "#c08a5c" },
    ];
    const carpet = mesh(rbox(3.4, 0.02, 1.4, 0.01), mat("#a65a4b", { roughness: 0.95 }));
    carpet.position.set(0, top + 0.01, 0.1);
    g.add(carpet);
    this.slots = {};
    for (const b of blocks) {
      const base = mesh(rbox(0.7, b.h, 0.7, 0.04, 3), mat("#efe6d6", { roughness: 0.6 }));
      base.position.set(b.x, top + b.h / 2 + 0.02, 0.1);
      const cap = mesh(rbox(0.72, 0.05, 0.72, 0.02), mat(b.col, { roughness: 0.35, metalness: 0.5 }));
      cap.position.set(b.x, top + b.h + 0.02, 0.1);
      const num = mesh(geo("podiumNum", () => new THREE.PlaneGeometry(0.34, 0.2)), new THREE.MeshStandardMaterial({ map: T.signTexture(String(b.rank), { w: 128, h: 80, bg: "#efe6d6", fg: "#7f4136", border: b.col }), roughness: 0.8 }), { cast: false });
      num.position.set(b.x, top + b.h / 2 + 0.02, 0.1 + 0.352);
      g.add(base, cap, num);
      this.slots[b.rank] = new V3(b.x, top + b.h + 0.045, 0.1);
    }
    // 「府城美食王」地面彩繪（放在頒獎台前方，不會被角色徽章擋住）
    const face = mesh(geo("podiumSign", () => new THREE.PlaneGeometry(1.9, 0.34)), new THREE.MeshStandardMaterial({ map: T.signTexture("府城美食王", { w: 768, h: 136, bg: "#f6efe1", fg: "#7f4136", border: "#c9a24b" }), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }), { cast: false });
    face.rotation.x = -Math.PI / 2;
    face.position.set(0, top + 0.025, 0.95);
    g.add(face);
    for (const x of [-1.25, 1.25]) {
      const post = mesh(rbox(0.06, 0.75, 0.06, 0.015), mat(T.PAL.woodDark));
      post.position.set(x, top + 0.375, -0.3);
      g.add(post);
      const l = P.makeLantern(0.75);
      l.position.set(x, top + 0.72, -0.22);
      g.add(l);
    }
    // 結算帳冊（左右兩側）
    const ledger = mesh(rbox(0.5, 0.06, 0.36, 0.015), mat("#6f8b74", { roughness: 0.8 }));
    ledger.position.set(-1.45, top + 0.05, 0.35);
    ledger.rotation.y = 0.3;
    const page = mesh(geo("ledgerPage", () => new THREE.PlaneGeometry(0.44, 0.3)), new THREE.MeshStandardMaterial({ map: T.deedTexture(), roughness: 0.9 }), { cast: false });
    page.rotation.set(-Math.PI / 2, 0, 0.3);
    page.position.set(-1.45, top + 0.085, 0.35);
    const pile = P.makeCoinStack(8, 99);
    pile.position.set(1.45, top, 0.35);
    const pile2 = P.makeCoinStack(5, 98);
    pile2.position.set(1.62, top, 0.2);
    g.add(ledger, page, pile, pile2);
    return g;
  }

  /** 進入 / 維持結算畫面（可重複呼叫）。animated=false 時直接放到最終位置 */
  setPodium(state, animated = false) {
    const res = state.results;
    if (!res) return;
    if (!this.podium) {
      this.podium = this.buildPodium();
      this.scene.add(this.podium);
      this.b.setStageVisible(false);
      this.podium.rotation.y = this.b.azimuth;
      this.podiumAz = this.b.azimuth;
    }
    this.podiumKey = `${state.id}:${state.version}:${this.b.azimuth.toFixed(2)}`;
    const ranking = res.ranking;
    const winners = res.winners || [];
    let fourthIdx = 0;
    const place = [];
    ranking.forEach((row) => {
      const tk = this.b.tokens.get(row.player);
      if (!tk) return;
      let pos;
      if (!row.bankrupt && row.rank <= 3) {
        const sameRank = ranking.filter((x) => !x.bankrupt && x.rank === row.rank);
        const idx = sameRank.indexOf(row);
        pos = this.slots[row.rank].clone().add(new V3((idx - (sameRank.length - 1) / 2) * 0.32, 0, 0));
      } else {
        pos = new V3(1.25 + fourthIdx * 0.35, this.b.floorY, 0.75);
        fourthIdx++;
      }
      pos.applyAxisAngle(new V3(0, 1, 0), this.b.azimuth);
      place.push({ tk, row, pos });
    });
    const last = ranking.length >= 2 ? ranking[ranking.length - 1] : null;
    for (const { tk, row, pos } of place) {
      tk.podium = pos;
      tk.moving = false;
      tk.bankrupt = false; // 破產玩家也一起出現在結算畫面
      tk.group.visible = true;
      const isWinner = winners.includes(row.player);
      const rig = tk.rig;
      const settle = () => {
        tk.pos.copy(pos);
        tk.to.copy(pos);
        if (isWinner) {
          rig.setCrown(P.makeCrown());
          const trophy = P.makeTrophy();
          trophy.scale.setScalar(0.9);
          rig.hold(trophy, "R");
          rig.play("victory");
        } else if (last && row.player === last.player && ranking.length >= 3 || row.bankrupt) {
          rig.play("sigh");
          if (!tk.cloud) {
            tk.cloud = iconSprite("cloud", { size: 0.42 });
            tk.cloud.position.set(0, 1.25, 0);
            tk.group.add(tk.cloud);
          }
        } else {
          rig.play("clap");
        }
      };
      if (animated && !this.skipping) {
        const from = tk.pos.clone();
        tk.scripted = true;
        this.tweens.add({
          dur: 0.9, delay: 0.1 * row.rank, easing: ease.inOut,
          update: (e) => { arcPoint(from, pos, 0.9, e, tk.pos); },
          done: () => { tk.scripted = false; settle(); },
        });
      } else {
        settle();
      }
    }
    // V4.0：冠軍頭上的聚光燈光柱與地面光圈
    const champ = place.find((p) => winners.includes(p.row.player));
    if (champ && !this.podium.userData.spot) {
      const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.55, 2.6, 24, 1, true),
        new THREE.MeshBasicMaterial({ color: "#fff1c8", transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const base = champ.pos.clone();
      cone.position.set(base.x, base.y + 1.3, base.z);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: T.ringTexture(), color: "#ffe2a0", transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
      glow.position.set(base.x, base.y + 0.01, base.z);
      cone.renderOrder = 9; glow.renderOrder = 3;
      this.scene.add(cone, glow);
      this.podium.userData.spot = [cone, glow];
    }
    if (animated && !this.skipping) {
      const w = place.find((p) => winners.includes(p.row.player));
      if (w) {
        setTimeout(() => {
          if (!this.podium) return;
          this.confettiAt(w.pos.clone().add(new V3(0, 1.6, 0)), 140, 2.2);
          this.burst(w.pos.clone().add(new V3(0, 1.0, 0)), 40);
          this.firework();
        }, 1000 / timing.scale);
      }
    }
    // 結算時背景光線稍微變暗，讓頒獎台更醒目
    this.b.dimLevel = 0.8;
  }

  clearPodium() {
    this.podiumKey = null;
    if (!this.podium) return;
    this.cam.release();
    for (const m of this.podium.userData.spot || []) { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
    this.scene.remove(this.podium);
    this.podium = null;
    this.b.setStageVisible(true);
    this.b.dimLevel = 1;
    this.confetti.clear();
    for (const tk of this.b.tokens.values()) {
      tk.podium = null;
      tk.rig.stopAction();
      tk.rig.clearHold();
      tk.rig.clearCrown();
      if (tk.cloud) { disposeSprite(tk.cloud); tk.cloud = null; }
      tk.tile = null; // 下次 update 直接放回格子
    }
  }

  resetDice() {
    const d = this.b.dice;
    d.position.copy(this.diceHome);
    d.quaternion.copy(this.diceHomeRot);
    d.scale.setScalar(1);
  }
}
