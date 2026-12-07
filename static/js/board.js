// 棋盤繪製（V1.0 為 2D 版，第二階段改為 Three.js 3D 場景）
import { el, money } from "./util.js";

export const TYPE_INFO = {
  start: { icon: "🚉", label: "起點" },
  store: { icon: "🏠", label: "美食店" },
  task: { icon: "📜", label: "美食任務" },
  event: { icon: "🃏", label: "美食事件" },
  fund: { icon: "💰", label: "美食基金" },
  scenic: { icon: "🏯", label: "景點" },
  rest: { icon: "☕", label: "休息站" },
};

export class Board {
  constructor(root, meta, onTileClick) {
    this.root = root;
    this.meta = meta;
    this.tiles = [];
    this.onTileClick = onTileClick;
    this.build();
  }

  build() {
    this.root.innerHTML = "";
    const center = el("div", { class: "board-center", "aria-hidden": "true" }, [
      el("div", { class: "center-title" }, "府城美食探索圖"),
    ]);
    this.root.appendChild(center);
    for (const t of this.meta.board) {
      const info = TYPE_INFO[t.type];
      const tile = el("button", {
        type: "button",
        class: "tile",
        "data-type": t.type,
        "data-index": String(t.index),
        style: `grid-row:${t.row + 1};grid-column:${t.col + 1}`,
      }, [
        el("span", { class: "t-band" }),
        el("span", { class: "t-no" }, String(t.index)),
        el("span", { class: "t-icon", "aria-hidden": "true" }, info.icon),
        el("span", { class: "t-name" }, t.short),
        el("span", { class: "t-sub" }, this.subText(t)),
        el("span", { class: "t-owner" }),
        el("span", { class: "t-tokens" }),
      ]);
      tile.addEventListener("click", () => this.onTileClick(t.index));
      this.tiles.push(tile);
      this.root.appendChild(tile);
    }
  }

  subText(t) {
    if (t.type === "store") return money(t.price);
    if (t.type === "fund" || t.type === "scenic") return (t.amount > 0 ? "+" : "−") + money(Math.abs(t.amount));
    if (t.type === "start") return "+$500";
    return TYPE_INFO[t.type].label;
  }

  /** 依狀態更新持有者、加倍標記與棋子位置。positions: {playerId: tileIndex} */
  update(state, positions) {
    const players = state.players;
    this.tiles.forEach((tile, i) => {
      const t = this.meta.board[i];
      const ownerId = state.owners[String(i)];
      const band = tile.querySelector(".t-band");
      const ownerEl = tile.querySelector(".t-owner");
      tile.classList.toggle("owned", ownerId !== undefined);
      if (ownerId !== undefined) {
        const owner = players[ownerId];
        band.style.background = owner.character_info.color;
        ownerEl.textContent = `${owner.character_info.emoji}${owner.name}`;
        ownerEl.style.color = owner.character_info.color;
      } else {
        band.style.background = "";
        ownerEl.textContent = "";
      }
      let boost = tile.querySelector(".t-boost");
      if (state.boosts[String(i)] !== undefined) {
        if (!boost) tile.appendChild(el("span", { class: "t-boost" }, "×2"));
      } else if (boost) boost.remove();

      const tokens = tile.querySelector(".t-tokens");
      tokens.innerHTML = "";
      const here = players.filter((p) => !p.bankrupt && positions[p.id] === i);
      for (const p of here) {
        tokens.appendChild(el("span", {
          class: "token" + (p.id === state.current ? " active" : ""),
          style: `--c:${p.character_info.color}`,
          title: p.name,
          "data-player": String(p.id),
        }, p.character_info.emoji));
      }
      tile.classList.toggle("current-here", state.phase !== "game_over" && positions[state.current] === i);
      const label = [`第 ${i} 格`, t.name, TYPE_INFO[t.type].label];
      if (t.type === "store") {
        label.push(`價格 ${money(t.price)}`);
        if (ownerId !== undefined) label.push(`持有者 ${players[ownerId].name}，過路費 ${money(state.tolls[String(i)])}`);
        else label.push("尚未售出");
      }
      if (here.length) label.push(`棋子：${here.map((p) => p.name).join("、")}`);
      tile.setAttribute("aria-label", label.join("，"));
    });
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
