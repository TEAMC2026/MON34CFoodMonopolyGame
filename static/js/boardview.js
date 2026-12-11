// 棋盤顯示控制：3D 場景（Three.js）為主，2D 棋盤為備援與無障礙文字版
// 對 main.js 提供與 V1.0 Board 相同的介面：update / hop / highlight / clearHighlights
import { Board } from "./board.js";

export class BoardView {
  /**
   * @param {object} els {wrap, board2d, board3d}
   * @param {object} meta
   * @param {object} opts {onTileClick, shouldAnimate, mode, quality, onModeChange}
   */
  constructor(els, meta, opts) {
    this.els = els;
    this.meta = meta;
    this.opts = opts;
    this.board2d = new Board(els.board2d, meta, opts.onTileClick);
    this.board3d = null;
    this.mode = "2d";
    this.lastArgs = null;
    this.failReason = "";
  }

  /** 嘗試建立 3D 場景；失敗時保持 2D */
  async init3D() {
    try {
      const mod = await import("./scene3d/board3d.js");
      if (!mod.webglAvailable()) throw new Error("此瀏覽器不支援 WebGL");
      this.board3d = new mod.Board3D(this.els.board3d, this.meta, {
        onTileClick: this.opts.onTileClick,
        shouldAnimate: this.opts.shouldAnimate,
        quality: this.opts.quality,
        ambient: this.opts.ambient,
        timeMode: this.opts.timeMode,
        onUi: this.opts.onUi,
        onAutoLowQuality: this.opts.onAutoLowQuality,
        onContextLost: () => {
          this.failReason = "3D 繪圖內容遺失，已切換為 2D 棋盤";
          this.board3d = null;
          this.setMode("2d");
          if (this.opts.onFallback) this.opts.onFallback(this.failReason);
        },
      });
      return true;
    } catch (e) {
      console.warn("3D 場景無法啟用：", e);
      this.failReason = e && e.message ? e.message : "3D 場景無法啟用";
      this.board3d = null;
      return false;
    }
  }

  get has3D() { return !!this.board3d; }

  setMode(mode) {
    this.mode = mode === "3d" && this.board3d ? "3d" : "2d";
    const wrap = this.els.wrap;
    wrap.classList.toggle("mode-3d", this.mode === "3d");
    wrap.classList.toggle("mode-2d", this.mode === "2d");
    this.els.board3d.hidden = this.mode !== "3d";
    // V4.5：購買面板在 2D / 3D 都使用，放進目前顯示的棋盤裡（停在棋盤正下方，不遮住中央）
    const dock = document.getElementById("b3-decision");
    const host = this.mode === "3d" ? this.els.board3d : this.els.board2d;
    if (dock && host && dock.parentElement !== host) host.appendChild(dock);
    if (this.mode === "3d" && this.lastArgs) this.board3d.update(...this.lastArgs);
    if (this.opts.onModeChange) this.opts.onModeChange(this.mode);
    return this.mode;
  }

  update(state, positions) {
    this.lastArgs = [state, positions];
    this.board2d.update(state, positions);
    if (this.board3d) this.board3d.update(state, positions);
  }

  hop(playerId) {
    this.board2d.hop(playerId);
    if (this.board3d) this.board3d.hop(playerId);
  }

  highlight(index, cls, ms) {
    this.board2d.highlight(index, cls, ms);
    if (this.board3d) this.board3d.highlight(index, cls, ms);
  }

  clearHighlights() {
    this.board2d.clearHighlights();
    if (this.board3d) this.board3d.clearHighlights();
  }
}
