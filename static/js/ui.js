// 介面元件：玩家資訊、操作面板、卡牌與各種視窗
import { el, money, signedMoney } from "./util.js";
import { TYPE_INFO } from "./board.js";
import { avatarNode } from "./avatars.js";

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------- modals
let lastFocus = null;
export function openModal(id) {
  const m = $(id);
  if (!m) return;
  if (m.hidden) lastFocus = document.activeElement;
  m.hidden = false;
  const focusable = m.querySelector("button:not([disabled]), [href], input, select");
  if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 30);
}
export function closeModal(id) {
  const m = $(id);
  if (!m || m.hidden) return;
  m.hidden = true;
  if (lastFocus && document.contains(lastFocus)) {
    try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
}
export function isOpen(id) {
  return !$(id).hidden;
}

export function initModalClosers() {
  document.querySelectorAll("[data-open]").forEach((b) =>
    b.addEventListener("click", () => openModal(b.getAttribute("data-open"))));
  document.querySelectorAll(".modal [data-close]").forEach((b) =>
    b.addEventListener("click", () => closeModal(b.closest(".modal").id)));
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    for (const id of ["modal-rules", "modal-assets", "modal-tile"]) {
      if (isOpen(id)) { closeModal(id); return; }
    }
  });
}

/** 卡牌視窗：spec = {tag, tagClass, title, body: Node, actions: [{label, primary, onClick, disabled}]} */
export function showCard(spec) {
  const tag = $("card-tag");
  tag.textContent = spec.tag;
  tag.className = "card-tag " + (spec.tagClass || "");
  $("card-title").textContent = spec.title;
  const body = $("card-body");
  body.innerHTML = "";
  if (spec.body) body.appendChild(spec.body);
  setCardActions(spec.actions || []);
  const sheet = $("card-sheet");
  const wasOpen = isOpen("modal-card");
  if (!wasOpen || spec.reanimate) {
    sheet.style.animation = "none";
    void sheet.offsetWidth;
    sheet.style.animation = "";
  }
  openModal("modal-card");
}
export function setCardActions(actions) {
  const box = $("card-actions");
  box.innerHTML = "";
  for (const a of actions) {
    const b = el("button", {
      type: "button",
      class: "btn " + (a.primary ? "btn-primary" : "btn-ghost"),
      "data-action": a.action || null,
    }, a.label);
    b.disabled = !!a.disabled;
    b.addEventListener("click", a.onClick);
    box.appendChild(b);
  }
}
export function closeCard() {
  closeModal("modal-card");
}

// ------------------------------------------------------------- toast
export function toast(text, type = "") {
  const layer = $("toast-layer");
  const t = el("div", { class: "toast " + type, role: type === "error" ? "alert" : "status" }, text);
  layer.appendChild(t);
  setTimeout(() => t.remove(), type === "error" ? 4200 : 2600);
  while (layer.children.length > 3) layer.firstChild.remove();
}

// ------------------------------------------------------------- confirm
export function confirmDialog(text, yesLabel = "確定") {
  return new Promise((resolve) => {
    $("confirm-text").textContent = text;
    const yes = $("confirm-yes");
    const no = $("confirm-no");
    yes.textContent = yesLabel;
    const done = (v) => {
      yes.onclick = null;
      no.onclick = null;
      closeModal("modal-confirm");
      resolve(v);
    };
    yes.onclick = () => done(true);
    no.onclick = () => done(false);
    openModal("modal-confirm");
  });
}

// ------------------------------------------------------------- players
export function renderPlayers(state, display) {
  const list = $("player-list");
  list.innerHTML = "";
  for (const p of state.players) {
    const ci = p.character_info;
    const cash = display ? display.cash[p.id] : p.cash;
    const isTurn = p.id === state.current && state.phase !== "game_over";
    const flags = [];
    if (p.skip_turn) flags.push("⏸ 下回合暫停");
    if (p.double_task) flags.push("🐟 任務獎金加倍");
    if (p.bankrupt) flags.push("💥 已破產");
    const card = el("li", {
      class: "pcard" + (isTurn ? " turn" : "") + (p.bankrupt ? " bankrupt" : ""),
      style: `--c:${ci.color}`,
      "data-player": String(p.id),
    }, [
      el("div", { class: "pcard-head" }, [
        el("span", { class: "pcard-seat", title: `第 ${p.id + 1} 順位`, "aria-label": `第 ${p.id + 1} 順位` }, String(p.id + 1)),
        avatarNode(ci, "pcard-avatar"),
        el("span", { class: "pcard-name" }, p.name),
        isTurn ? el("span", { class: "pcard-turn-tag" }, "目前回合") : null,
        el("span", { class: "pcard-rank" }, p.bankrupt ? "破產" : `第 ${p.rank} 名`),
      ]),
      // V5.0 精簡卡片：現金與總資產放大，其餘資訊改為一排小標籤（同樣的資料，高度約減少一半）
      el("div", { class: "pcard-main" }, [
        el("span", { class: "pcard-k" }, "現金"),
        el("b", { class: "pcard-cash" }, money(cash)),
        el("span", { class: "pcard-total" }, ["總資產 ", el("b", {}, money(p.bankrupt ? 0 : cash + p.store_value))]),
      ]),
      el("ul", { class: "pcard-chips" }, [
        el("li", { title: "持有店家：間數・價值" }, `🏠 ${p.store_count}間 ${money(p.store_value)}`),
        el("li", { title: "完成任務數" }, `⭐ 任務${p.tasks_completed}`),
        el("li", { title: "目前位置" }, `📍 第${display ? display.pos[p.id] : p.position}格`),
        el("li", { title: "經過起點（完成圈數）" }, `🔁 ${p.laps}圈`),
      ]),
      flags.length ? el("div", { class: "pcard-flags" }, flags.join("　")) : null,
    ]);
    list.appendChild(card);
  }
}

export function floatDelta(playerId, delta) {
  const card = document.querySelector(`.pcard[data-player="${playerId}"]`);
  if (!card) return;
  const f = el("span", { class: "float-delta " + (delta >= 0 ? "plus" : "minus") }, signedMoney(delta));
  card.appendChild(f);
  setTimeout(() => f.remove(), 1400);
}

export function renderLog(state) {
  const log = $("log");
  log.innerHTML = "";
  const items = [...state.log].reverse();
  for (const item of items) log.appendChild(el("li", {}, item.text));
}

// ------------------------------------------------------------- tile info
export function showTileInfo(meta, state, index) {
  const t = meta.board[index];
  const info = TYPE_INFO[t.type];
  $("tile-title").textContent = `${info.icon} ${t.name}`;
  const body = $("tile-body");
  body.innerHTML = "";
  const rows = [["格號", `第 ${index} 格`], ["類型", info.label]];
  if (t.type === "store") {
    const ownerId = state ? state.owners[String(index)] : undefined;
    rows.push(["招牌美食", t.food]);
    rows.push(["購買價格", money(t.price)]);
    rows.push(["過路費", `${money(t.toll)}（店主有 2 間以上：${money(t.chain_toll)}）`]);
    rows.push(["變賣價格", money(t.sell_price)]);
    if (ownerId !== undefined) {
      rows.push(["持有者", state.players[ownerId].name]);
      rows.push(["目前過路費", money(state.tolls[String(index)]) + (state.boosts[String(index)] !== undefined ? "（部落客推薦加倍中）" : "")]);
    } else rows.push(["持有者", "尚未售出"]);
  } else if (t.desc) {
    rows.push(["說明", t.desc]);
  }
  const dl = el("dl", { class: "kv" });
  for (const [k, v] of rows) { dl.appendChild(el("dt", {}, k)); dl.appendChild(el("dd", {}, v)); }
  body.appendChild(dl);
  openModal("modal-tile");
}

// ------------------------------------------------------------- assets
export function renderAssets(meta, state) {
  const body = $("assets-body");
  body.innerHTML = "";
  for (const p of state.players) {
    const ci = p.character_info;
    const stores = p.properties.map((i) => {
      const t = meta.board[i];
      const boosted = state.boosts[String(i)] !== undefined ? " ×2" : "";
      return el("span", { class: "deed" }, `📜 ${t.name}（${money(t.price)}，過路費 ${money(state.tolls[String(i)] || 0)}${boosted}）`);
    });
    body.appendChild(el("div", { class: "asset-player", style: `--c:${ci.color}` }, [
      el("h3", { class: "asset-name" }, [avatarNode(ci, "asset-avatar"), ` ${p.name}${p.bankrupt ? "（已破產）" : ""}`]),
      el("div", {}, `現金 ${money(p.cash)}　店家價值 ${money(p.store_value)}　總資產 ${money(p.total_assets)}　完成任務 ${p.tasks_completed} 個（累計獎金 ${money(p.task_rewards)}）`),
      el("div", { class: "asset-stores" }, stores.length ? stores : [el("span", {}, "尚未持有店家")]),
    ]));
  }
  body.appendChild(el("p", { class: "reward" }, "總資產 = 現金 + 店家價值（以購買價計）。任務獎金已計入現金，不重複計算。"));
}

// ------------------------------------------------------------- results
const REASON_TEXT = {
  laps: (s) => `${s.players[s.lap_finisher].name} 率先完成第 3 圈，遊戲結束`,
  time: () => "遊戲時間到，最後順位玩家完成回合後結算",
  only_one_left: () => "只剩一位玩家未破產，遊戲結束",
};

export function renderResults(state) {
  const r = state.results;
  if (!r) return;
  const winners = r.winners.map((id) => state.players[id]);
  $("result-winner").textContent = winners.length
    ? winners.map((p) => `${p.character_info.emoji} ${p.name}`).join("、") + " 獲得「府城美食王」！"
    : "所有玩家都破產了，本場沒有美食王";
  $("result-reason").textContent = REASON_TEXT[r.reason](state);
  const table = $("result-table");
  table.innerHTML = "";
  table.appendChild(el("thead", {}, el("tr", {}, ["名次", "玩家", "剩餘現金", "店家", "店家價值", "完成任務", "總資產"].map((h) => el("th", { scope: "col" }, h)))));
  const tbody = el("tbody");
  for (const row of r.ranking) {
    const p = state.players[row.player];
    tbody.appendChild(el("tr", { class: r.winners.includes(row.player) ? "winner" : "" }, [
      el("td", { "data-label": "名次" }, row.bankrupt ? "破產" : (row.rank === 1 ? "🏆 1" : String(row.rank))),
      el("td", { class: "result-name" }, [avatarNode(p.character_info, "result-avatar"), ` ${row.name}`]),
      el("td", { class: "num", "data-label": "現金" }, money(row.cash)),
      el("td", { class: "num", "data-label": "店家" }, `${row.store_count} 間`),
      el("td", { class: "num", "data-label": "店家價值" }, money(row.store_value)),
      el("td", { class: "num", "data-label": "完成任務" }, `${row.tasks_completed} 個`),
      el("td", { class: "num", "data-label": "總資產" }, money(row.total)),
    ]));
  }
  table.appendChild(tbody);
}

// ------------------------------------------------------------- card bodies
export function taskCardBody(card, opts = {}) {
  const wrap = el("div");
  wrap.appendChild(el("p", { class: "question" }, card.question));
  const options = el("div", { class: "options", role: "group", "aria-label": "答案選項" });
  card.options.forEach((text, i) => {
    const b = el("button", { type: "button", class: "option", "data-choice": String(i) }, `(${"ABC"[i]}) ${text}`);
    if (opts.onPick) b.addEventListener("click", () => opts.onPick(i));
    b.disabled = !!opts.disabled;
    options.appendChild(b);
  });
  wrap.appendChild(options);
  const rewardText = opts.double ? `獎勵：${money(card.reward)} × 2（贊助特權）` : `獎勵：${money(card.reward)}`;
  wrap.appendChild(el("p", { class: "reward" }, rewardText));
  return wrap;
}

export function markAnswer(choice, correctChoice, correct, reward) {
  document.querySelectorAll("#card-body .option").forEach((b) => {
    const i = Number(b.getAttribute("data-choice"));
    b.disabled = true;
    if (i === correctChoice) b.classList.add("correct");
    else if (i === choice) b.classList.add("wrong");
  });
  const body = $("card-body");
  body.appendChild(el("p", { class: "card-result " + (correct ? "good" : "bad") }, [
    correct ? el("span", { class: "stamp" }, "完成") : null,
    correct ? ` 答對了！獲得 ${money(reward)}` : `答錯了！正確答案是 (${"ABC"[correctChoice]})`,
  ]));
}

export function storeCardBody(tile, extra = []) {
  const dl = el("dl", { class: "kv" });
  const rows = [
    ["招牌美食", tile.food],
    ["購買價格", money(tile.price)],
    ["過路費", `${money(tile.toll)}（連鎖 ${money(tile.chain_toll)}）`],
    ...extra,
  ];
  for (const [k, v] of rows) { dl.appendChild(el("dt", {}, k)); dl.appendChild(el("dd", {}, v)); }
  return el("div", {}, [el("p", { class: "question" }, `${TYPE_INFO.store.icon} ♨ 香氣撲鼻的「${tile.name}」`), dl]);
}

// ------------------------------------------------------------- V3.0：3D 場景上方的事件提示（不遮擋棋盤中央）
let bannerTimer = null;
export function banner3d({ tag = "", title = "", text = "", tone = "", ms = 2200 } = {}) {
  const b = $("b3-banner");
  if (!b) return;
  b.innerHTML = "";
  b.className = "b3-banner" + (tone ? ` ${tone}` : "");
  if (tag) b.appendChild(el("span", { class: "b3-banner-tag" }, tag));
  b.appendChild(el("b", { class: "b3-banner-title" }, title));
  if (text) b.appendChild(el("span", { class: "b3-banner-text" }, text));
  b.hidden = false;
  b.style.animation = "none";
  void b.offsetWidth;
  b.style.animation = "";
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(hideBanner3d, ms);
}
export function hideBanner3d() {
  const b = $("b3-banner");
  if (b) b.hidden = true;
  clearTimeout(bannerTimer);
}

/** V3.0：銅錢 / 地契從 3D 角色位置飛進玩家面板（玩家資金區、持有欄） */
export function flyToPanel({ kind = "coin", player, x, y }) {
  const card = document.querySelector(`.pcard[data-player="${player}"]`);
  if (!card || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const r = card.getBoundingClientRect();
  const tx = Math.min(Math.max(r.left + r.width * 0.75, 10), window.innerWidth - 10);
  const ty = Math.min(Math.max(r.top + 30, 10), window.innerHeight - 10);
  const node = el("div", { class: `fly-token fly-${kind}`, "aria-hidden": "true" });
  document.body.appendChild(node);
  const dx = tx - x, dy = ty - y;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const anim = node.animate([
    { transform: `translate(${x}px, ${y}px) scale(0.6)`, opacity: 0 },
    { transform: `translate(${x + dx * 0.4}px, ${y + dy * 0.4 - 60}px) scale(1.2)`, opacity: 1, offset: 0.4 },
    { transform: `translate(${tx}px, ${ty}px) scale(0.7)`, opacity: 0.9 },
  ], { duration: reduce ? 1 : 750, easing: "cubic-bezier(.4,.1,.3,1)" });
  anim.onfinish = () => {
    node.remove();
    card.classList.remove("pcard-hit", "pcard-hit-deed");
    void card.offsetWidth;
    card.classList.add(kind === "deed" ? "pcard-hit-deed" : "pcard-hit");
  };
}

// ------------------------------------------------------------- 修正：3D 模式的購買面板（不遮擋抵達店家的動畫與鏡頭）
let dockKey = "";
export function showDecisionDock({ key = "", tag = "", title = "", rows = [], actions = [] }) {
  const d = $("b3-decision");
  if (!d) return;
  d.innerHTML = "";
  dockKey = key;
  const head = el("div", { class: "b3-decision-head" }, [
    el("span", { class: "b3-decision-tag" }, tag),
    el("b", { class: "b3-decision-title" }, title),
  ]);
  const dl = el("dl", { class: "b3-decision-kv" });
  for (const [k, v] of rows) { dl.appendChild(el("dt", {}, k)); dl.appendChild(el("dd", {}, v)); }
  const bar = el("div", { class: "b3-decision-actions" });
  for (const a of actions) {
    const btn = el("button", { type: "button", class: `btn ${a.primary ? "btn-primary" : "btn-ghost"}`, "data-action": a.action || "" }, a.label);
    btn.addEventListener("click", () => {
      bar.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      a.onClick();
    });
    bar.appendChild(btn);
  }
  const close = el("button", { type: "button", class: "b3-decision-close", "aria-label": "收起購買面板（可用下方「查看店家」再打開）", title: "收起" }, "×");
  close.addEventListener("click", () => hideDecisionDock());
  d.append(close, head, dl, bar);
  d.hidden = false;
  document.body.classList.add("dock-open");
}
export function hideDecisionDock() {
  const d = $("b3-decision");
  if (d) { d.hidden = true; d.innerHTML = ""; }
  document.body.classList.remove("dock-open");
  dockKey = "";
}
export function decisionDockKey() { return dockKey; }
export function decisionDockOpen() { const d = $("b3-decision"); return !!d && !d.hidden; }
