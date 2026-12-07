// 動畫控制：所有等待都可以被「跳過動畫」立即結束
export class Animator {
  constructor() {
    this.active = false;
    this.skipping = false;
    this.waiters = new Set();
    this.skipListeners = new Set();
  }

  /** V3.0：按下「跳過動畫」時通知（3D 演出立即完成） */
  onSkip(fn) {
    this.skipListeners.add(fn);
  }

  /** V3.0：等待一個 Promise（例如 3D 演出），跳過動畫時立即結束 */
  race(promise) {
    if (this.skipping) return Promise.resolve();
    return new Promise((resolve) => {
      const entry = { timer: null, resolve };
      this.waiters.add(entry);
      Promise.resolve(promise).catch(() => {}).then(() => {
        this.waiters.delete(entry);
        resolve();
      });
    });
  }

  begin() {
    this.active = true;
    this.skipping = false;
  }

  end() {
    this.active = false;
    this.skipping = false;
    this.waiters.clear();
  }

  wait(ms) {
    if (this.skipping) return Promise.resolve();
    return new Promise((resolve) => {
      const entry = { timer: null, resolve };
      entry.timer = setTimeout(() => {
        this.waiters.delete(entry);
        resolve();
      }, ms);
      this.waiters.add(entry);
    });
  }

  /** 等待玩家按下按鈕（register 會收到 done 回呼），跳過動畫時立即結束 */
  waitFor(register) {
    if (this.skipping) return Promise.resolve();
    return new Promise((resolve) => {
      const entry = { timer: null, resolve };
      this.waiters.add(entry);
      register(() => {
        this.waiters.delete(entry);
        resolve();
      });
    });
  }

  skip() {
    if (!this.active) return;
    this.skipping = true;
    for (const fn of this.skipListeners) {
      try { fn(); } catch (e) { /* ignore */ }
    }
    for (const w of this.waiters) {
      if (w.timer) clearTimeout(w.timer);
      w.resolve();
    }
    this.waiters.clear();
  }
}
