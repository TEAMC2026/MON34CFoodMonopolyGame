// 2D 棋盤（V1.0 文字版 → V4.5 改為與 3D 場景相同的平面版本）
// 格子、外側店面 / 地標、中央展示台、卡槽、棋子都與 3D 場景對應，只是沒有立體感。
// 不需要 WebGL：無法使用 3D 時也是完整的備援畫面；3D 模式時保留為螢幕閱讀器用的文字結構。
import { el, money } from "./util.js";
import { avatarNode } from "./avatars.js";
import { drawTile, drawBuilding, drawCenter, brickPaveDataURL } from "./flatart.js";

export const TYPE_INFO = {
  start: { icon: "🚉", label: "起點" },
  store: { icon: "🏠", label: "美食店" },
  task: { icon: "📜", label: "美食任務" },
  event: { icon: "🃏", label: "美食事件" },
  fund: { icon: "💰", label: "美食基金" },
  scenic: { icon: "🏯", label: "景點" },
  rest: { icon: "☕", label: "休息站" },
};

const COLS = 9, ROWS = 5;

/** 前進方向（與 3D 相同：0 = 向右，順時針） */
function travelDir(i) {
  if (i < 8) return 0;
  if (i < 12) return Math.PI / 2;
  if (i < 20) return Math.PI;
  return -Math.PI / 2;
}

export class Board {
  constructor(root, meta, onTileClick) {
    this.root = root;
    this.meta = meta;
    this.tiles = [];
    this.buildings = [];
    this.onTileClick = onTileClick;
    this.portrait = false;
    this.dice = null;
    this.lastState = null;
    this.build();
  }

  build() {
    this.root.innerHTML = "";
    this.root.classList.add("flat");
    // V5.1 外圈街道改為紅磚人行道（與 3D 相同）
    const bp = brickPaveDataURL();
    if (bp) { this.root.style.backgroundImage = `url(${bp})`; this.root.style.backgroundSize = "150px 150px"; }
    this.center = el("div", { class: "board-center", "aria-hidden": "true" }, [
      el("canvas", { class: "center-art" }),
      el("div", { class: "center-title sr-only" }, "府城美食探索圖"),
    ]);
    // 木框棋盤底座（與 3D 棋盤底座相同的木色邊框）
    this.base = el("div", { class: "board-base", "aria-hidden": "true" });
    this.root.appendChild(this.base);
    this.root.appendChild(this.center);
    for (const t of this.meta.board) {
      // 外側的店面 / 地標（與 3D 街景相同的位置）
      const b = el("div", { class: "bld", "aria-hidden": "true", "data-index": String(t.index) }, [el("canvas")]);
      this.buildings.push(b);
      this.root.appendChild(b);
      const tile = el("button", {
        type: "button",
        class: "tile",
        "data-type": t.type,
        "data-index": String(t.index),
        "aria-label": `第 ${t.index} 格，${t.name}`,
      }, [
        el("canvas", { class: "t-art", width: "320", height: "320", "aria-hidden": "true" }),
        el("span", { class: "t-tokens", "aria-hidden": "true" }),
      ]);
      tile.addEventListener("click", () => this.onTileClick(t.index));
      tile.drawKey = null;
      this.tiles.push(tile);
      this.root.appendChild(tile);
    }
    this.layout();
    // 依容器寬高切換橫式 / 直式（直式時與 3D 一樣把棋盤轉 90°），並重畫插畫
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(() => this.onResize());
      this.ro.observe(this.root);
      if (this.root.parentElement) this.ro.observe(this.root.parentElement);
    } else {
      window.addEventListener("resize", () => this.onResize());
    }
  }

  onResize() {
    // 依外層容器寬度判斷（棋盤本身在 3D 模式時是隱藏的 1px，放大模式時寬度又受高度限制）
    const host = this.root.parentElement || this.root;
    const w = host.clientWidth;
    const portrait = w > 0 && w < 600;
    if (portrait !== this.portrait) {
      this.portrait = portrait;
      this.layout();
      this.tiles.forEach((t) => { t.drawKey = null; });
      if (this.lastState) this.update(this.lastState, this.lastPositions);
    }
    clearTimeout(this.artTimer);
    this.artTimer = setTimeout(() => this.drawArt(), 60);
  }

  /** 格子在畫面上的列 / 欄（直式時順時針轉 90°） */
  cell(t) {
    return this.portrait ? { r: t.col, c: ROWS - 1 - t.row } : { r: t.row, c: t.col };
  }

  layout() {
    const R = this.portrait ? COLS : ROWS, C = this.portrait ? ROWS : COLS;
    this.root.classList.toggle("portrait", this.portrait);
    this.root.style.setProperty("--rows", String(R));
    this.root.style.setProperty("--cols", String(C));
    this.center.style.gridArea = `3 / 3 / ${R + 1} / ${C + 1}`;
    this.base.style.gridArea = `2 / 2 / ${R + 2} / ${C + 2}`;
    this.meta.board.forEach((t, i) => {
      const { r, c } = this.cell(t);
      this.tiles[i].style.gridArea = `${r + 2} / ${c + 2}`;
      // 外側一圈：上 / 下 / 左 / 右，四角放在對角
      let br = r + 2, bc = c + 2;
      if (r === 0) br = 1;
      if (r === R - 1) br = R + 2;
      if (c === 0) bc = 1;
      if (c === C - 1) bc = C + 2;
      const b = this.buildings[i];
      b.style.gridArea = `${br} / ${bc}`;
      b.dataset.side = br === 1 ? "top" : br === R + 2 ? "bottom" : bc === 1 ? "left" : "right";
      const corner = (r === 0 || r === R - 1) && (c === 0 || c === C - 1);
      b.classList.toggle("corner", corner);
    });
  }

  setDice(n) {
    const v = Number(n) || null;
    if (v === this.dice) return;
    this.dice = v;
    this.drawCenterArt();
  }

  drawCenterArt() {
    const cv = this.center.querySelector("canvas");
    const w = this.center.clientWidth, h = this.center.clientHeight;
    if (!w || !h) return;
    try { drawCenter(cv, w, h, this.dice); } catch (e) { console.warn("2D 中央插畫繪製失敗", e); }
  }

  drawArt() {
    this.drawCenterArt();
    const st = this.lastState;
    this.buildings.forEach((b, i) => {
      const w = b.clientWidth, h = b.clientHeight;
      if (!w || !h) return;
      const ownerId = st ? st.owners[String(i)] : undefined;
      const color = ownerId !== undefined && st ? st.players[ownerId].character_info.color : null;
      const key = `${w}x${h}|${color || ""}`;
      if (b.drawKey === key) return;
      b.drawKey = key;
      try { drawBuilding(b.firstChild, w, h, this.meta.board[i], color); } catch (e) { console.warn("2D 店面繪製失敗", e); }
    });
  }

  subText(t) {
    if (t.type === "store") return money(t.price);
    if (t.type === "fund" || t.type === "scenic") return (t.amount > 0 ? "+" : "−") + money(Math.abs(t.amount));
    if (t.type === "start") return "+$500";
    return TYPE_INFO[t.type].label;
  }

  /** 依狀態更新持有者、加倍標記與棋子位置。positions: {playerId: tileIndex} */
  update(state, positions) {
    this.lastState = state;
    this.lastPositions = positions;
    const players = state.players;
    this.tiles.forEach((tile, i) => {
      const t = this.meta.board[i];
      const ownerId = state.owners[String(i)];
      const owner = ownerId !== undefined ? players[ownerId] : null;
      const boost = state.boosts[String(i)] !== undefined;
      tile.classList.toggle("owned", !!owner);
      if (owner) tile.style.setProperty("--owner", owner.character_info.color);
      else tile.style.removeProperty("--owner");
      const key = `${ownerId ?? ""}|${boost}|${owner ? owner.name : ""}|${this.portrait}`;
      if (key !== tile.drawKey) {
        tile.drawKey = key;
        try {
          drawTile(tile.querySelector(".t-art"), t, {
            dir: travelDir(i) + (this.portrait ? Math.PI / 2 : 0),
            ownerColor: owner ? owner.character_info.color : null,
            ownerName: owner ? owner.name : null,
            boost,
          });
        } catch (e) { console.warn("2D 格子繪製失敗", e); }
      }

      // 棋子：與 3D 相同的角色頭像 + 座位號碼（玩家顏色）
      const tokens = tile.querySelector(".t-tokens");
      tokens.innerHTML = "";
      const here = players.filter((p) => !p.bankrupt && positions[p.id] === i);
      tokens.classList.toggle("many", here.length > 2);
      for (const p of here) {
        tokens.appendChild(el("span", {
          class: "token" + (p.id === state.current ? " active" : ""),
          style: `--c:${p.character_info.color}`,
          title: p.name,
          "data-player": String(p.id),
        }, [avatarNode(p.character_info, "token-av"), el("b", { class: "token-seat", "data-seat": String(p.id + 1) })]));
      }
      tile.classList.toggle("current-here", state.phase !== "game_over" && positions[state.current] === i);
      const label = [`第 ${i} 格`, t.name, TYPE_INFO[t.type].label, this.subText(t)];
      if (t.type === "store") {
        if (owner) label.push(`持有者 ${owner.name}，過路費 ${money(state.tolls[String(i)])}`);
        else label.push("尚未售出");
      }
      if (boost) label.push("過路費加倍");
      if (here.length) label.push(`棋子：${here.map((p) => `${p.id + 1} 號 ${p.name}`).join("、")}`);
      tile.setAttribute("aria-label", label.join("，"));
    });
    this.drawArt();
  }

  hop(playerId) {
    const tok = this.root.querySelector(`.token[data-player="${playerId}"]`);
    if (tok) {
      tok.classList.remove("hop");
      void tok.offsetWidth;
      tok.classList.add("hop");
    }
  }

  highlight(index, cls = "landing", ms = 900) {
    const tile = this.tiles[index];
    if (!tile) return;
    tile.classList.add(cls);
    setTimeout(() => tile.classList.remove(cls), ms);
  }

  clearHighlights() {
    this.tiles.forEach((t) => t.classList.remove("landing", "flash"));
  }
}
