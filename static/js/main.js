// 府城美食 大富翁 V2.0 — 前端主控制流程（V2.0 新增 3D 場景與角色）
import { api, ApiError } from "./api.js";
import { BoardView } from "./boardview.js";
import { avatarNode, setPortrait } from "./avatars.js";
import { setSoundEnabled, sfx } from "./sfx.js";
import { initMusic, setMusicEnabled, unlockMusic, musicEnabled, musicInfo, _musicOutput, duckMusic } from "./music.js";
import { Animator } from "./anim.js";
import * as ui from "./ui.js";
import { el, money, formatTime, storage } from "./util.js";

const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "tainan-food-monopoly:game";
const SETUP_KEY = "tainan-food-monopoly:setup";
const VIEW_KEY = "tainan-food-monopoly:view";
const TIME_MODES = ["auto", "morning", "noon", "afternoon", "night"];
// 視角：斜俯視 → 跟隨（第三人稱）→ 環繞 → 頂視角
const VIEW_MODES = ["tilt", "chase", "front", "orbit", "top", "pano"];
const VIEW_LABEL = { tilt: "斜俯視", chase: "跟隨", front: "前方", orbit: "環繞", top: "頂視角", pano: "全景" };
const VIEW_HINT = {
  tilt: "拖曳平移・滾輪 / 雙指縮放・點格子看詳情",
  chase: "第三人稱跟隨目前玩家・左右拖曳轉向・滾輪拉近拉遠",
  front: "從前方面對目前玩家・左右拖曳轉向・滾輪拉近拉遠",
  orbit: "拖曳旋轉與調整角度・滾輪 / 雙指縮放・點格子看詳情",
  top: "頂視角：看清所有格號與路線・拖曳平移",
  pano: "全景模式：整個棋盤與街景一直在畫面中，事件不切特寫・拖曳平移・滾輪縮放",
};
const TIME_LABEL = { auto: "自動", morning: "早晨", noon: "中午", afternoon: "下午", night: "晚上" };
const reducedMotion = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

const app = {
  meta: null,
  state: null,      // 伺服器最新狀態（唯一真實來源）
  view: null,       // 動畫播放中顯示用的暫時狀態
  board: null,
  anim: new Animator(),
  busy: false,
  receivedAt: 0,
  lastDice: null,
  resultShownFor: null,
  setup: { count: 2, players: [], timeLimit: 30 },
};

// ================================================================ setup
function defaultSetup() {
  const chars = app.meta.characters;
  return chars.slice(0, 4).map((c, i) => ({ name: `玩家${i + 1}`, character: c.id }));
}

function loadSetup() {
  app.setup.players = defaultSetup();
  app.setup.timeLimit = app.meta.rules.default_time_limit_minutes;
  const saved = storage.get(SETUP_KEY);
  if (!saved) return;
  try {
    const s = JSON.parse(saved);
    if ([2, 3, 4].includes(s.count)) app.setup.count = s.count;
    if (app.meta.rules.time_limit_options.includes(s.timeLimit)) app.setup.timeLimit = s.timeLimit;
    if (Array.isArray(s.players)) {
      s.players.slice(0, 4).forEach((p, i) => {
        if (p && typeof p.name === "string") app.setup.players[i].name = p.name.slice(0, 12);
        if (p && app.meta.characters.some((c) => c.id === p.character)) app.setup.players[i].character = p.character;
      });
    }
  } catch (e) { /* ignore */ }
}

/** V4.9 後手補償：顯示各順位的起始資金 */
function seatCashNote(i) {
  const r = (app.meta && app.meta.rules) || {};
  const n = app.setup ? app.setup.count : 4;
  const base = r.start_cash ?? 2000;
  const bonus = (r.seat_bonus_by_count && r.seat_bonus_by_count[String(n)]) ?? r.seat_bonus ?? 0;
  const cash = base + bonus * i;
  return el("span", { class: "seat-cash", title: i ? `後手補償：比第 1 順位多 $${(bonus * i).toLocaleString()}` : "第 1 順位先擲骰" },
    i ? `起始 $${cash.toLocaleString()}（+$${(bonus * i).toLocaleString()}）` : `起始 $${cash.toLocaleString()}`);
}

function renderSetup() {
  document.querySelectorAll("#player-count button").forEach((b) => {
    const on = Number(b.dataset.count) === app.setup.count;
    b.classList.toggle("on", on);
    b.setAttribute("aria-checked", on ? "true" : "false");
  });
  const list = $("player-setup-list");
  list.innerHTML = "";
  const active = app.setup.players.slice(0, app.setup.count);
  // V4.2：角色可以自由選擇（不再鎖住別人已選的角色），只在角色重複時提示並阻止開始遊戲
  const dupSeats = (i) => active.map((q, j) => (j !== i && q.character === active[i].character ? j + 1 : 0)).filter(Boolean);
  active.forEach((p, i) => {
    const input = el("input", { type: "text", maxlength: "12", value: p.name, "aria-label": `第 ${i + 1} 位玩家名稱`, id: `pname-${i}` });
    input.addEventListener("input", () => { p.name = input.value; });
    const options = el("div", { class: "char-options", role: "radiogroup", "aria-label": `第 ${i + 1} 位玩家角色` });
    for (const c of app.meta.characters) {
      const on = p.character === c.id;
      const b = el("button", {
        type: "button", role: "radio", class: "char-option" + (on ? " on" : ""),
        "aria-checked": on ? "true" : "false", title: c.trait, "data-char": c.id,
      }, [avatarNode(c, "char-avatar"), `${c.name}（${c.animal}）`]);
      // 顯示其他玩家已選（僅提示，仍可點選）
      const others = active.map((q, j) => (j !== i && q.character === c.id ? j + 1 : 0)).filter(Boolean);
      if (others.length) {
        b.classList.add("taken");
        b.appendChild(el("small", { class: "char-taken" }, `第${others.join("、")}位已選`));
        b.title = `${c.trait}（第 ${others.join("、")} 位玩家已選擇）`;
      }
      b.addEventListener("click", () => { p.character = c.id; renderSetup(); });
      options.appendChild(b);
    }
    const dups = dupSeats(i);
    list.appendChild(el("div", { class: "player-setup" + (dups.length ? " conflict" : "") }, [
      el("div", { class: "player-setup-head" }, [el("span", { class: "seat" }, `第 ${i + 1} 順位`), input, seatCashNote(i)]),
      options,
      dups.length ? el("p", { class: "char-conflict", role: "alert" }, `⚠ 與第 ${dups.join("、")} 位玩家的角色重複，請換一個角色`) : null,
    ].filter(Boolean)));
  });
  // 有重複時停用「開始遊戲」並說明原因
  const conflict = new Set(active.map((q) => q.character)).size !== active.length;
  $("btn-start").disabled = conflict;
  $("setup-error").textContent = conflict ? "每位玩家必須選擇不同的角色，請先修正重複的角色。" : "";
  const sel = $("time-limit");
  if (!sel.options.length) {
    for (const m of app.meta.rules.time_limit_options) sel.appendChild(el("option", { value: String(m) }, `${m} 分鐘`));
    sel.addEventListener("change", () => { app.setup.timeLimit = Number(sel.value); });
  }
  sel.value = String(app.setup.timeLimit);
}

function fixCharacterConflicts() {
  const active = app.setup.players.slice(0, app.setup.count);
  const used = new Set();
  for (const p of active) {
    if (used.has(p.character)) {
      const free = app.meta.characters.find((c) => !used.has(c.id) && !active.some((q) => q !== p && q.character === c.id));
      if (free) p.character = free.id;
    }
    used.add(p.character);
  }
}

async function startGame() {
  const players = app.setup.players.slice(0, app.setup.count).map((p, i) => ({
    name: (p.name || "").trim() || `玩家${i + 1}`,
    character: p.character,
  }));
  const err = $("setup-error");
  err.textContent = "";
  if (new Set(players.map((p) => p.character)).size !== players.length) {
    err.textContent = "每位玩家必須選擇不同的角色";
    return;
  }
  const btn = $("btn-start");
  btn.disabled = true;
  try {
    storage.set(SETUP_KEY, JSON.stringify({ count: app.setup.count, timeLimit: app.setup.timeLimit, players: app.setup.players }));
    const res = await api.create(players, app.setup.timeLimit);
    await enterGame(res.state, { fresh: true });
  } catch (e) {
    err.textContent = e.message;
  } finally {
    btn.disabled = false;
  }
}

function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === id));
  window.scrollTo(0, 0);
  syncMenuBackdrop();
  requestAnimationFrame(fitBig);
}

// ================================================================ V4.8 首頁：標題畫面與 3D 府城夜景背景
/** 首頁時把 3D 場景移到全螢幕背景（夜晚、鏡頭環繞）；進入遊戲時放回棋盤區 */
function syncMenuBackdrop() {
  const b3 = app.board && app.board.board3d;
  const el3 = $("board3d");
  const stage = $("menu-stage");
  const onMenu = $("screen-setup").classList.contains("active");
  if (onMenu && b3) {
    if (el3.parentElement !== stage) {
      app.b3Home = { parent: el3.parentElement, next: el3.nextSibling };
      stage.appendChild(el3);
    }
    el3.hidden = false;
    document.body.classList.add("menu-3d");
    b3.attractShift = window.innerWidth >= 1100 ? 2.6 : 0;
    b3.setAttract(true);
  } else {
    if (app.b3Home && el3.parentElement === stage) app.b3Home.parent.insertBefore(el3, app.b3Home.next);
    document.body.classList.remove("menu-3d");
    if (b3) b3.setAttract(false);
    if (app.board && b3) app.board.setMode(app.board.mode);
  }
}

function initTitleGate() {
  const gate = $("title-gate");
  const enter = () => {
    if (gate.hidden || gate.classList.contains("leaving")) return;
    gate.classList.add("leaving");
    document.body.classList.add("entered");
    unlockMusic();
    sfx.fanfare();
    const b3 = app.board && app.board.board3d;
    if (b3 && b3.attract && b3.ambientOn()) b3.celebrate(4);
    setTimeout(() => {
      gate.hidden = true;
      const first = document.querySelector("#player-setup-list input");
      if (first) first.focus({ preventScroll: true });
    }, reducedMotion() ? 60 : 800);
  };
  $("btn-enter").addEventListener("click", enter);
  $("btn-enter").focus({ preventScroll: true });
}

/** 開場大片的電影黑邊與片頭字卡 */
function showCinema() {
  const host = $("board3d");
  const c = el("div", { class: "cine", "aria-hidden": "true" }, [
    el("div", { class: "cine-bar cine-top" }),
    el("div", { class: "cine-bar cine-bottom" }),
    el("div", { class: "cine-title" }, [
      el("span", { class: "ct-kicker" }, "臺南府城 · 美食冒險"),
      el("span", { class: "ct-main" }, "府城美食 大富翁"),
      el("span", { class: "ct-sub" }, "第 1 輪 · 美食之旅開始！"),
    ]),
  ]);
  host.appendChild(c);
  requestAnimationFrame(() => c.classList.add("on"));
  return c;
}

function hideCinema(c) {
  c.classList.remove("on");
  c.classList.add("off");
  setTimeout(() => c.remove(), 700);
}

function backToMenu() {
  if (isBig()) $("btn-big").click(); // 回主選單時離開放大模式
  app.anim.skip();
  storage.remove(STORAGE_KEY);
  app.state = null;
  app.view = null;
  app.lastDice = null;
  ["modal-card", "modal-result", "modal-assets", "modal-tile"].forEach(ui.closeModal);
  $("resume-row").hidden = true;
  renderSetup();
  showScreen("screen-setup");
}

// ================================================================ game
async function enterGame(state, { fresh = false } = {}) {
  if (app.boardReady) await app.boardReady;
  app.state = state;
  app.view = null;
  app.receivedAt = Date.now();
  app.lastDice = null;
  app.resultShownFor = null;
  storage.set(STORAGE_KEY, state.id);
  ui.closeModal("modal-result");
  ui.closeCard();
  showScreen("screen-game");
  renderAll();
  await playOpening(fresh);
}

/**
 * 開場運鏡（可跳過；播放時遊戲按鈕鎖定）。
 * V4.8：新遊戲播放約 8 秒的開場大片（夜空俯衝、煙火、角色從天而降）；繼續上一場時播放原本約 3 秒的開場。
 */
async function playOpening(fresh = false) {
  const b3 = app.board && app.board.mode === "3d" ? app.board.board3d : null;
  if (!b3 || !app.state || app.state.phase === "game_over" || app.anim.active) return;
  const grand = fresh && b3.ambientOn();
  app.anim.begin();
  setAnimLabel(grand ? "開場大片…" : "開場動畫…", "跳過開場 ⏭");
  renderControl();
  const cine = grand ? showCinema() : null;
  if (grand) duckMusic(0.35, 6);
  try {
    await app.anim.race(grand ? b3.playGrandOpening(app.state) : b3.playOpening(app.state));
  } finally {
    if (cine) hideCinema(cine);
    b3.endSequence(app.state);
    app.anim.end();
    setAnimLabel();
    renderAll();
  }
}

function setAnimLabel(text = "動畫播放中…", button = "跳過動畫 ⏭") {
  $("anim-text").textContent = text;
  $("btn-skip").textContent = button;
}

function current() {
  return app.view || app.state;
}

function locked() {
  return app.busy || app.anim.active;
}

function renderAll() {
  const s = current();
  if (!s) return;
  const positions = {};
  s.players.forEach((p) => { positions[p.id] = p.position; });
  app.board.update(s, positions);
  ui.renderPlayers(s);
  ui.renderLog(app.state);
  renderControl();
  updateClock();
  if (!locked()) syncPhaseModal();
}

function actionButton(label, action, data, opts = {}) {
  const b = el("button", {
    type: "button",
    class: "btn " + (opts.primary ? "btn-primary" : "btn-ghost"),
    "data-action": action,
  }, label);
  b.disabled = locked() || !!opts.disabled;
  b.addEventListener("click", () => (opts.onClick ? opts.onClick() : sendAction(action, data)));
  // V5.0 鍵盤快速鍵：擲骰、確認、結束回合可按空白鍵
  if (opts.primary && KEY_ACTIONS.includes(action)) {
    b.title = "快速鍵：空白鍵";
    b.appendChild(el("kbd", { class: "key-hint", "aria-hidden": "true" }, "空白鍵"));
  }
  return b;
}

// 可以用空白鍵 / Enter 觸發的主要操作（不含購買等會花錢的決定）
const KEY_ACTIONS = ["roll", "confirm"];

function renderControl() {
  const s = current();
  const p = s.players[s.current];
  const ci = p.character_info;
  const avatar = $("turn-avatar");
  if (avatar.dataset.char !== ci.id) {
    avatar.innerHTML = "";
    avatar.appendChild(avatarNode(ci, "turn-avatar-inner"));
    avatar.dataset.char = ci.id;
  }
  $("turn-banner").style.setProperty("--c", ci.color);
  avatar.style.setProperty("--c", ci.color);
  $("turn-name").textContent = s.phase === "game_over" ? "遊戲結束" : `輪到 ${p.name}`;
  $("turn-phase").textContent = s.phase === "game_over"
    ? "結算完成"
    : `第 ${s.round} 輪 · ${app.anim.active ? "動畫播放中" : s.phase_label}`;
  const dice = $("dice");
  if (!dice.classList.contains("rolling")) dice.textContent = app.lastDice ?? "?";
  if (!dice.classList.contains("rolling") && app.board && app.board.board2d) app.board.board2d.setDice(app.lastDice);
  $("message").textContent = app.anim.active ? "" : app.state.message;

  const box = $("actions");
  box.innerHTML = "";
  const st = app.state;
  const me = st.players[st.current];
  const animating = app.anim.active;
  $("anim-bar").hidden = !animating;
  if (animating) return;

  switch (st.phase) {
    case "await_roll":
      box.appendChild(actionButton("🎲 擲骰子", "roll", null, { primary: true }));
      break;
    case "skip_notice":
      box.appendChild(actionButton("確認（本回合暫停）", "confirm", null, { primary: true }));
      break;
    case "buy_decision": {
      const t = app.meta.board[st.pending.tile];
      box.appendChild(actionButton(`📜 購買店家 ${money(t.price)}`, "buy", null, { primary: true }));
      box.appendChild(actionButton("跳過購買", "skip_buy"));
      box.appendChild(actionButton("查看店家", "view", null, { onClick: () => syncPhaseModal(true) }));
      break;
    }
    case "answer_question":
      box.appendChild(actionButton("📜 回答問題", "view", null, { primary: true, onClick: () => syncPhaseModal(true) }));
      break;
    case "choose_boost":
      box.appendChild(el("p", { class: "hint" }, "選擇一間自己的店家，本輪過路費加倍："));
      for (const i of me.properties) {
        box.appendChild(actionButton(`${app.meta.board[i].name}`, "choose_boost", { tile: i }, { primary: true }));
      }
      break;
    case "liquidate": {
      box.appendChild(el("p", { class: "hint" }, `需支付 ${money(st.pending.amount)}（${st.pending.reason}），還差 ${money(st.pending.shortfall)}。變賣店家可拿回購買價一半：`));
      const list = el("div", { class: "sell-list" });
      for (const i of me.properties) {
        const t = app.meta.board[i];
        list.appendChild(actionButton(`變賣 ${t.name} +${money(t.sell_price)}`, "sell", { tile: i }));
      }
      box.appendChild(list);
      box.appendChild(actionButton("宣告破產", "declare_bankruptcy", null, {
        onClick: async () => {
          if (await ui.confirmDialog(`確定要讓 ${me.name} 宣告破產嗎？破產後將退出本場遊戲。`, "宣告破產")) sendAction("declare_bankruptcy");
        },
      }));
      break;
    }
    case "turn_end":
      box.appendChild(actionButton("下一步：結束回合 ▶", "confirm", null, { primary: true }));
      break;
    case "game_over":
      box.appendChild(actionButton("🏆 查看結算", "results", null, { primary: true, onClick: () => { ui.renderResults(st); ui.openModal("modal-result"); } }));
      box.appendChild(actionButton("重新開始", "restart", null, { onClick: restartGame }));
      box.appendChild(actionButton("返回主選單", "menu", null, { onClick: backToMenu }));
      break;
    default:
      break;
  }
}

/** 依目前階段開啟需要玩家決定的視窗（購買店家、回答問題、結算） */
function syncPhaseModal(force = false) {
  const s = app.state;
  if (!s || locked()) return;
  if (s.phase !== "buy_decision") ui.hideDecisionDock();
  if (s.phase === "buy_decision") {
    const t = app.meta.board[s.pending.tile];
    // 購買面板：停在棋盤正下方、不加深色背景，抵達店家的鏡頭與動畫保持可見（V4.5 起 2D 棋盤也相同）
    if (app.board) {
      if (ui.isOpen("modal-card")) ui.closeCard();
      if (!force && ui.decisionDockKey() === `buy-${s.version}`) return;
      ui.showDecisionDock({
        key: `buy-${s.version}`,
        tag: "美食店", title: t.name,
        rows: [["招牌美食", t.food], ["購買價格", money(t.price)], ["過路費", money(t.toll)], ["你的現金", money(s.players[s.current].cash)]],
        actions: [
          { label: `📜 購買 ${money(t.price)}`, primary: true, action: "buy", onClick: () => sendAction("buy") },
          { label: "跳過購買", action: "skip_buy", onClick: () => sendAction("skip_buy") },
        ],
      });
      return;
    }
    if (!force && ui.isOpen("modal-card") && $("card-sheet").dataset.key === `buy-${s.version}`) return;
    ui.showCard({
      tag: "美食店", tagClass: "store", title: t.name,
      body: ui.storeCardBody(t, [["你的現金", money(s.players[s.current].cash)]]),
      actions: [
        { label: `購買 ${money(t.price)}`, primary: true, action: "buy", onClick: () => sendAction("buy") },
        { label: "跳過購買", action: "skip_buy", onClick: () => sendAction("skip_buy") },
        { label: "先看棋盤", onClick: () => ui.closeCard() },
      ],
    });
    $("card-sheet").dataset.key = `buy-${s.version}`;
  } else if (s.phase === "answer_question") {
    if (!force && ui.isOpen("modal-card") && $("card-sheet").dataset.key === `q-${s.version}`) return;
    const card = s.pending.card;
    ui.showCard({
      tag: "📜 美食任務卡", title: card.title,
      body: ui.taskCardBody(card, { double: s.pending.double, onPick: (i) => sendAction("answer", { choice: i }) }),
      actions: [{ label: "先看棋盤", onClick: () => ui.closeCard() }],
    });
    $("card-sheet").dataset.key = `q-${s.version}`;
  } else {
    if (ui.isOpen("modal-card")) ui.closeCard();
    $("card-sheet").dataset.key = "";
    if (s.phase === "game_over" && app.resultShownFor !== s.id + ":" + s.version) {
      app.resultShownFor = s.id + ":" + s.version;
      ui.renderResults(s);
      ui.openModal("modal-result");
    }
  }
}

// ================================================================ actions
async function sendAction(action, data) {
  if (locked() || !app.state) return;
  app.busy = true;
  renderControl();
  document.querySelectorAll("#card-actions button, #card-body .option").forEach((b) => { b.disabled = true; });
  ui.hideDecisionDock(); // 送出後立即收起購買面板，避免重複點擊
  const prev = app.state;
  try {
    const res = await api.action(prev.id, { action, player: prev.current, version: prev.version, data: data || {} });
    app.state = res.state;
    app.receivedAt = Date.now();
    app.busy = false;
    await playEvents(prev, res.state);
    // V4.0：沒有事件時也同步鏡頭（例如跳過購買後回到棋盤全景）
    if (app.board.board3d) app.board.board3d.syncCamera(app.state);
  } catch (e) {
    app.busy = false;
    handleError(e);
  } finally {
    app.busy = false;
    renderAll();
  }
}

function handleError(e) {
  ui.toast(e.message || "發生錯誤", "error");
  if (e instanceof ApiError) {
    if (e.state) {
      app.state = e.state;
      app.receivedAt = Date.now();
    } else if (e.status === 404) {
      storage.remove(STORAGE_KEY);
      // V5.2：伺服器重新啟動（例如免費主機休眠）後這場遊戲已不存在，提供直接回首頁，避免卡在遊戲畫面
      if (app.state && !app.lostPrompt) {
        app.lostPrompt = true;
        ui.confirmDialog("這場遊戲已失效（伺服器可能剛重新啟動）。要回到首頁重新開始嗎？玩家名稱與角色設定會保留。", "回到首頁")
          .then((yes) => { app.lostPrompt = false; if (yes) backToMenu(); });
      }
    }
  }
}

async function restartGame() {
  if (!app.state || locked()) return;
  try {
    const res = await api.restart(app.state.id);
    await enterGame(res.state, { fresh: true });
    ui.toast("新的一場開始了！所有玩家資料已恢復初始狀態");
  } catch (e) {
    handleError(e);
    renderAll();
  }
}

// ================================================================ animation
function clone(o) { return JSON.parse(JSON.stringify(o)); }

/** V3.0：哪些 money 事件已經由其他事件的 3D 演出呈現（過路費、購買、變賣），避免重複播放 */
function coveredMoney(events) {
  const covered = new Set();
  events.forEach((ev, i) => {
    if (ev.type === "coins") {
      for (let j = i - 1; j >= Math.max(0, i - 3); j--) {
        const m = events[j];
        if (m.type === "money" && (m.player === ev.source || m.player === ev.target)) covered.add(j);
      }
    } else if (ev.type === "buy") {
      const m = events[i - 1];
      if (m && m.type === "money" && m.player === ev.player && m.delta === -ev.price) covered.add(i - 1);
    }
  });
  return covered;
}

async function playEvents(prev, next) {
  const events = next.events || [];
  if (!events.length) return;
  const anim = app.anim;
  const view = clone(prev);
  view.phase = "animating";
  app.view = view;
  anim.begin();
  ui.closeModal("modal-tile");
  renderAll();
  const name = (id) => view.players[id].name;
  const fast = () => anim.skipping;
  // 3D 模式：事件以場景演出呈現；2D 模式維持 V1.0 的畫面
  const b3 = app.board.mode === "3d" ? app.board.board3d : null;
  const covered = coveredMoney(events);
  const perform = (ev, extra = {}) => (b3 && !fast() ? anim.race(b3.perform(ev, { state: view, next, ...extra })) : Promise.resolve());

  try {
    for (let idx = 0; idx < events.length; idx++) {
      const ev = events[idx];
      switch (ev.type) {
        case "dice": {
          const d = $("dice");
          const spin3d = perform(ev);
          if (!fast()) {
            d.classList.add("rolling");
            let n = 0;
            const flat = !b3 && app.board.board2d; // V4.5：2D 棋盤中央的骰子也一起翻動
            const spin = setInterval(() => { const v = (n++ % 6) + 1; d.textContent = String(v); if (flat) flat.setDice(v); }, 70);
            await anim.wait(650);
            clearInterval(spin);
            d.classList.remove("rolling");
          }
          await spin3d;
          app.lastDice = ev.value;
          d.textContent = String(ev.value);
          if (app.board.board2d) app.board.board2d.setDice(ev.value);
          d.classList.remove("result"); void d.offsetWidth; d.classList.add("result");
          $("message").textContent = `${name(ev.player)} 擲出 ${ev.value} 點！`;
          await anim.wait(b3 ? 200 : 350);
          break;
        }
        case "move":
          if (b3 && !fast()) b3.setFollow(ev.player); // V4.0：鏡頭稍微跟隨移動中的角色
          for (const pos of ev.path) {
            view.players[ev.player].position = pos;
            if (!fast()) {
              app.board.update(view, positionsOf(view));
              app.board.hop(ev.player);
              app.board.highlight(pos, "landing", 260);
            }
            await anim.wait(270);
          }
          if (b3) b3.setFollow(null);
          app.board.update(view, positionsOf(view));
          break;
        case "land":
          if (!fast()) app.board.highlight(ev.tile, "landing", 1000);
          $("message").textContent = `${name(ev.player)} 抵達「${app.meta.board[ev.tile].name}」`;
          if (b3) await perform(ev);
          else await anim.wait(320);
          break;
        case "money":
          view.players[ev.player].cash += ev.delta;
          ui.renderPlayers(view);
          if (!fast()) ui.floatDelta(ev.player, ev.delta);
          if (b3 && !covered.has(idx)) {
            if (!fast()) ui.banner3d({ tone: ev.delta >= 0 ? "good" : "bad", title: `${name(ev.player)} ${ev.delta >= 0 ? "獲得" : "支付"} ${money(Math.abs(ev.delta))}`, text: ev.reason || "" });
            await perform(ev);
          } else {
            await anim.wait(b3 ? 120 : 420);
          }
          break;
        case "coins":
          if (b3) {
            if (!fast()) ui.banner3d({ tone: "bad", tag: "支付過路費", title: `${name(ev.source)} → ${name(ev.target)}　${money(ev.amount)}` });
            await perform(ev);
          } else {
            if (!fast()) ui.toast(`🪙 ${name(ev.source)} → ${name(ev.target)}：${money(ev.amount)}`);
            await anim.wait(200);
          }
          break;
        case "toll_info": {
          const t = app.meta.board[ev.tile];
          if (b3) {
            if (!fast()) ui.banner3d({ tag: "美食店", title: `這是 ${name(ev.owner)} 的「${t.name}」`, text: `過路費 ${money(ev.toll)}` });
            await perform(ev);
            break;
          }
          if (!fast()) {
            ui.showCard({
              tag: "美食店", tagClass: "store", title: t.name, reanimate: true,
              body: el("div", {}, [
                el("p", { class: "question" }, `這是 ${name(ev.owner)} 的店！`),
                el("dl", { class: "kv" }, [el("dt", {}, "過路費"), el("dd", {}, money(ev.toll))]),
              ]),
              actions: [],
            });
          }
          await anim.wait(1300);
          ui.closeCard();
          break;
        }
        case "buy": {
          const t = app.meta.board[ev.tile];
          view.owners[String(ev.tile)] = ev.player;
          view.tolls[String(ev.tile)] = next.tolls[String(ev.tile)] || t.toll;
          const vp = view.players[ev.player];
          vp.properties.push(ev.tile);
          vp.store_count += 1;
          vp.store_value += t.price;
          app.board.update(view, positionsOf(view));
          ui.renderPlayers(view);
          if (b3) {
            if (!fast()) {
              app.board.highlight(ev.tile, "flash", 1800);
              ui.banner3d({ tone: "good", tag: "地契", title: `${name(ev.player)} 以 ${money(ev.price)} 買下「${t.name}」`, text: `其他玩家停留需付過路費 ${money(view.tolls[String(ev.tile)])}` });
            }
            await perform(ev);
            break;
          }
          if (!fast()) {
            app.board.highlight(ev.tile, "flash", 1800);
            ui.showCard({
              tag: "地契", tagClass: "store", title: t.name, reanimate: true,
              body: el("div", { class: "card-result good" }, [el("span", { class: "stamp" }, "已購買"), ` ${name(ev.player)} 以 ${money(ev.price)} 取得地契！`]),
              actions: [],
            });
          }
          await anim.wait(1500);
          ui.closeCard();
          break;
        }
        case "task_card":
          if (b3) {
            if (!fast()) ui.banner3d({ tag: "📜 美食任務", title: `${name(view.current)} 抽到一張美食任務卡！` });
            await perform(ev, { player: view.current });
          } else {
            if (!fast()) ui.toast("📜 抽到一張美食任務卡！");
            await anim.wait(350);
          }
          break;
        case "event_card": {
          const card = app.meta.event_cards.find((c) => c.id === ev.card);
          if (b3) await perform({ ...ev, player: view.current });
          if (!fast()) {
            ui.showCard({
              tag: `🃏 美食事件 · ${card.kind_label}`, tagClass: "event", title: card.title, reanimate: true,
              body: el("p", { class: "question" }, card.desc),
              actions: [],
            });
            await anim.waitFor((done) => ui.setCardActions([{ label: "知道了", primary: true, onClick: done }]));
          }
          ui.closeCard();
          if (b3 && !fast()) await anim.race(b3.returnCard());
          break;
        }
        case "answer": {
          if (!fast()) {
            if (!ui.isOpen("modal-card") && prev.pending && prev.pending.card) {
              ui.showCard({ tag: "📜 美食任務卡", title: prev.pending.card.title, body: ui.taskCardBody(prev.pending.card, { disabled: true }), actions: [] });
            }
            ui.markAnswer(ev.choice, ev.correct_choice, ev.correct, ev.reward);
            await anim.waitFor((done) => ui.setCardActions([{ label: "繼續", primary: true, onClick: done }]));
          }
          ui.closeCard();
          if (b3) {
            if (!fast()) ui.banner3d({ tone: ev.correct ? "good" : "bad", tag: "📜 任務結果", title: ev.correct ? `答對了！任務完成 +${money(ev.reward)}` : "答錯了，下次再加油！" });
            await perform(ev);
          }
          break;
        }
        case "boost":
          view.boosts[String(ev.tile)] = ev.player;
          app.board.update(view, positionsOf(view));
          if (!fast()) {
            app.board.highlight(ev.tile, "flash", 1800);
            if (b3) ui.banner3d({ tag: "📣 部落客推薦", title: `「${app.meta.board[ev.tile].name}」過路費加倍！` });
            else ui.toast(`📣 「${app.meta.board[ev.tile].name}」本輪過路費加倍！`);
          }
          if (b3) await perform(ev);
          else await anim.wait(600);
          break;
        case "sell": {
          const t = app.meta.board[ev.tile];
          delete view.owners[String(ev.tile)];
          delete view.boosts[String(ev.tile)];
          const vp = view.players[ev.player];
          vp.properties = vp.properties.filter((i) => i !== ev.tile);
          vp.store_count -= 1;
          vp.store_value -= t.price;
          if (b3) await perform(ev);
          app.board.update(view, positionsOf(view));
          if (!fast()) {
            if (b3) ui.banner3d({ tone: "bad", tag: "🏦 變賣", title: `${name(ev.player)} 將「${t.name}」賣回銀行`, text: `取得 ${money(ev.price)}` });
            else ui.toast(`🏦 ${name(ev.player)} 將「${t.name}」賣回銀行`);
          }
          await anim.wait(b3 ? 200 : 500);
          break;
        }
        case "bankrupt": {
          if (b3) {
            if (!fast()) ui.banner3d({ tone: "bad", tag: "💥 破產", title: `${name(ev.player)} 宣告破產` });
            await perform(ev);
          }
          const vp = view.players[ev.player];
          vp.bankrupt = true;
          for (const i of ev.released) { delete view.owners[String(i)]; delete view.boosts[String(i)]; }
          vp.properties = [];
          app.board.update(view, positionsOf(view));
          if (!fast() && !b3) ui.toast(`💥 ${name(ev.player)} 宣告破產`, "error");
          await anim.wait(b3 ? 200 : 900);
          break;
        }
        case "turn":
          view.current = ev.player;
          if (b3) {
            app.board.update(view, positionsOf(view));
            await perform(ev);
          }
          await anim.wait(150);
          break;
        case "game_over":
          if (b3) {
            if (!fast()) ui.banner3d({ tone: "good", tag: "🏆 遊戲結束", title: "府城美食王頒獎典禮", ms: 2600 });
            await perform(ev);
          }
          await anim.wait(300);
          break;
        default:
          break;
      }
    }
  } finally {
    // 不論正常結束或跳過，3D 場景都收到最終狀態
    if (b3) b3.endSequence(next);
    ui.hideBanner3d();
    anim.end();
    app.view = null;
    ui.closeCard();
    app.board.clearHighlights();
  }
}

function positionsOf(s) {
  const pos = {};
  s.players.forEach((p) => { pos[p.id] = p.position; });
  return pos;
}

// ================================================================ clock
function updateClock() {
  const s = app.state;
  if (!s) return;
  const extra = s.phase === "game_over" ? 0 : (Date.now() - app.receivedAt) / 1000;
  const elapsed = s.elapsed + extra;
  const remain = s.time_limit - elapsed;
  $("stat-round").textContent = String(s.round);
  $("stat-time").textContent = formatTime(elapsed);
  $("stat-remain").textContent = remain > 0 ? formatTime(remain) : "00:00";
  $("stat-remain").parentElement.classList.toggle("warn", remain <= 60);
  const warn = $("time-warning");
  if (s.phase !== "game_over" && remain <= 0) {
    warn.hidden = false;
    warn.textContent = "⏰ 遊戲時間到！本輪由最後一個順位的玩家完成回合後進入結算。";
  } else if (s.phase !== "game_over" && s.lap_finisher !== null) {
    warn.hidden = false;
    warn.textContent = `🏁 ${s.players[s.lap_finisher].name} 已完成第 3 圈，這一輪所有玩家完成回合後進入結算。`;
  } else {
    warn.hidden = true;
  }
}

// ================================================================ 3D 場景 / 頭像
function loadViewPrefs() {
  const defaults = { mode: "3d", quality: guessQuality(), view: "tilt", time: "auto", sound: true, music: true, autoCam: true, fps: false };
  try {
    const v = JSON.parse(storage.get(VIEW_KEY) || "{}");
    return {
      mode: v.mode === "2d" ? "2d" : defaults.mode,
      quality: v.quality === "low" || v.quality === "high" ? v.quality : defaults.quality,
      view: VIEW_MODES.includes(v.view) ? v.view : "tilt",
      time: TIME_MODES.includes(v.time) ? v.time : "auto",
      sound: v.sound !== false,
      music: v.music !== false,
      autoCam: v.autoCam !== false,
      fps: v.fps === true,
    };
  } catch (e) {
    return defaults;
  }
}

function guessQuality() {
  // 觸控小螢幕或核心數少的裝置預設低效能模式
  const small = Math.min(window.screen.width, window.screen.height) < 600;
  const cores = navigator.hardwareConcurrency || 4;
  return small || cores <= 2 ? "low" : "high";
}

function saveViewPrefs() {
  storage.set(VIEW_KEY, JSON.stringify(app.viewPrefs));
}

async function initPortraits() {
  try {
    const mod = await import("./scene3d/portraits.js");
    if (mod.generatePortraits(app.meta.characters)) {
      for (const c of app.meta.characters) setPortrait(c.id, mod.getPortrait(c.id));
    }
  } catch (e) {
    console.warn("角色頭像無法產生，改用 emoji", e);
  }
}

async function initBoard() {
  app.viewPrefs = loadViewPrefs();
  app.board = new BoardView(
    { wrap: $("board-wrap"), board2d: $("board"), board3d: $("board3d") },
    app.meta,
    {
      onTileClick: (i) => ui.showTileInfo(app.meta, current(), i),
      shouldAnimate: () => !app.anim.skipping,
      quality: app.viewPrefs.quality,
      ambient: !reducedMotion(),
      timeMode: app.viewPrefs.time,
      autoCam: app.viewPrefs.autoCam,
      onUi: (evt) => { if (evt.type === "fly") ui.flyToPanel(evt); },
      onModeChange: updateViewControls,
      onFallback: (msg) => ui.toast(msg, "error"),
      onAutoLowQuality: () => {
        app.viewPrefs.quality = "low";
        saveViewPrefs();
        updateViewControls();
        ui.toast("偵測到 3D 畫面較慢，已自動切換為低效能模式（可在棋盤左上角調整）");
      },
    },
  );
  setSoundEnabled(app.viewPrefs.sound);
  const ok = await app.board.init3D();
  $("btn-mode").hidden = !ok;
  if (ok) {
    app.board.board3d.setView(app.viewPrefs.view);
  }
  app.board.setMode(ok ? app.viewPrefs.mode : "2d");

  $("btn-mode").addEventListener("click", () => {
    const mode = app.board.setMode(app.board.mode === "3d" ? "2d" : "3d");
    app.viewPrefs.mode = mode;
    saveViewPrefs();
    ui.hideDecisionDock();
    syncPhaseModal(true); // 切換後把購買面板放到目前的棋盤
    renderControl();
  });
  $("btn-view").addEventListener("click", () => {
    const b3 = app.board.board3d;
    if (!b3) return;
    b3.setView(VIEW_MODES[(VIEW_MODES.indexOf(b3.view) + 1) % VIEW_MODES.length]);
    app.viewPrefs.view = b3.view;
    saveViewPrefs();
    updateViewControls();
    ui.toast(`視角：${VIEW_LABEL[b3.view]}`);
  });
  $("btn-zoom-in").addEventListener("click", () => app.board.board3d && app.board.board3d.zoomBy(1 / 1.2));
  $("btn-zoom-out").addEventListener("click", () => app.board.board3d && app.board.board3d.zoomBy(1.2));
  $("btn-cam-reset").addEventListener("click", () => app.board.board3d && app.board.board3d.resetCamera());
  // V4.0：設定面板（自動切鏡、畫質、時段、音效、FPS）
  const settingsBtn = $("btn-settings");
  const settings = $("b3-settings");
  const toggleSettings = (open) => {
    settings.hidden = !open;
    settingsBtn.setAttribute("aria-expanded", open ? "true" : "false");
  };
  settingsBtn.addEventListener("click", (e) => { e.stopPropagation(); toggleSettings(settings.hidden); });
  document.addEventListener("click", (e) => { if (!settings.hidden && !settings.contains(e.target) && e.target !== settingsBtn) toggleSettings(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !settings.hidden) toggleSettings(false); });
  $("btn-autocam").addEventListener("click", () => {
    app.viewPrefs.autoCam = !app.viewPrefs.autoCam;
    if (app.board.board3d) app.board.board3d.setAutoCam(app.viewPrefs.autoCam);
    saveViewPrefs();
    updateViewControls();
  });
  $("btn-fps").addEventListener("click", () => {
    app.viewPrefs.fps = !app.viewPrefs.fps;
    saveViewPrefs();
    updateViewControls();
  });
  $("btn-time").addEventListener("click", () => {
    const b3 = app.board.board3d;
    if (!b3) return;
    const next = TIME_MODES[(TIME_MODES.indexOf(app.viewPrefs.time) + 1) % TIME_MODES.length];
    app.viewPrefs.time = next;
    b3.setTimeMode(next);
    saveViewPrefs();
    updateViewControls();
  });
  $("btn-sound").addEventListener("click", () => {
    app.viewPrefs.sound = !app.viewPrefs.sound;
    setSoundEnabled(app.viewPrefs.sound);
    saveViewPrefs();
    updateViewControls();
  });
  $("btn-quality").addEventListener("click", () => {
    const b3 = app.board.board3d;
    if (!b3) return;
    b3.setQuality(b3.quality === "high" ? "low" : "high");
    app.viewPrefs.quality = b3.quality;
    saveViewPrefs();
    updateViewControls();
  });
  updateViewControls();
}

function updateViewControls() {
  const b = app.board;
  if (!b) return;
  const is3d = b.mode === "3d";
  const mb = $("btn-mode");
  mb.textContent = is3d ? "2D 棋盤" : "3D 場景";
  mb.setAttribute("aria-pressed", is3d ? "true" : "false");
  if (b.board3d) {
    $("btn-view").textContent = `🎥 ${VIEW_LABEL[b.board3d.view]}`;
    $("btn-view").setAttribute("aria-label", `目前視角：${VIEW_LABEL[b.board3d.view]}（按一下切換）`);
    $("board3d-hint").textContent = VIEW_HINT[b.board3d.view];
    $("btn-quality").textContent = b.board3d.quality === "high" ? "畫質：高" : "畫質：低";
    $("btn-time").textContent = `時段：${TIME_LABEL[app.viewPrefs.time]}`;
    $("btn-sound").textContent = app.viewPrefs.sound ? "音效：開" : "音效：關";
    $("btn-sound").setAttribute("aria-pressed", app.viewPrefs.sound ? "true" : "false");
    const reduce = reducedMotion();
    $("btn-autocam").textContent = reduce ? "自動切鏡：關（減少動態效果）" : `自動切鏡：${app.viewPrefs.autoCam ? "開" : "關"}`;
    $("btn-autocam").disabled = reduce;
    $("btn-autocam").setAttribute("aria-pressed", app.viewPrefs.autoCam && !reduce ? "true" : "false");
    $("btn-fps").textContent = `顯示 FPS：${app.viewPrefs.fps ? "開" : "關"}`;
    $("btn-fps").setAttribute("aria-pressed", app.viewPrefs.fps ? "true" : "false");
    $("b3-fps").hidden = !app.viewPrefs.fps || b.mode !== "3d";
    b.board3d.fpsEl = app.viewPrefs.fps ? $("b3-fps") : null;
  }
}

// ================================================================ init
async function init() {
  ui.initModalClosers();
  try {
    const meta = await api.meta();
    app.meta = meta;
  } catch (e) {
    $("setup-error").textContent = e.message;
    return;
  }
  await initPortraits();
  loadSetup();
  renderSetup();
  // 3D 場景建立需要一點時間：先顯示首頁，背景建立場景；開始遊戲前會等待完成
  app.boardReady = initBoard().then(() => syncMenuBackdrop());

  // V4.6 背景音樂：偏好記在瀏覽器；瀏覽器規定須在使用者第一次點擊後才能開始播放
  initMusic(loadViewPrefs().music);
  updateMusicButtons();
  const unlock = () => unlockMusic();
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("keydown", unlock, true);
  document.querySelectorAll(".btn-music").forEach((b) => b.addEventListener("click", () => {
    const on = !musicEnabled();
    setMusicEnabled(on);
    if (app.viewPrefs) { app.viewPrefs.music = on; saveViewPrefs(); }
    else {
      try { const v = JSON.parse(storage.get(VIEW_KEY) || "{}"); v.music = on; storage.set(VIEW_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ }
    }
    updateMusicButtons();
    ui.toast(on ? "🎵 背景音樂：開" : "🎵 背景音樂：關");
  }));

  document.querySelectorAll("#player-count button").forEach((b) =>
    b.addEventListener("click", () => {
      app.setup.count = Number(b.dataset.count);
      fixCharacterConflicts();
      renderSetup();
    }));
  $("btn-start").addEventListener("click", startGame);
  $("btn-skip").addEventListener("click", () => { app.anim.skip(); ui.closeCard(); ui.hideBanner3d(); });
  app.anim.onSkip(() => { if (app.board && app.board.board3d) app.board.board3d.skipPerformances(); });
  $("btn-assets").addEventListener("click", () => { if (app.state) { ui.renderAssets(app.meta, app.state); ui.openModal("modal-assets"); } });
  $("btn-menu").addEventListener("click", async () => {
    if (!app.state || app.state.phase === "game_over" || await ui.confirmDialog("返回主選單將放棄目前的遊戲進度，確定嗎？", "返回主選單")) backToMenu();
  });
  initBigMode();
  initTitleGate();
  $("btn-restart").addEventListener("click", restartGame);
  $("btn-to-menu").addEventListener("click", backToMenu);
  $("btn-view-board").addEventListener("click", () => ui.closeModal("modal-result"));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && app.anim.active) app.anim.skip();
    // V5.0：空白鍵 / Enter = 擲骰子、確認、結束回合（焦點在輸入框或按鈕上、有視窗開著、動畫播放中時不作用）
    if ((e.key === " " || e.key === "Enter") && !e.repeat && $("screen-game").classList.contains("active")) {
      const t = e.target;
      if (t && t.closest && t.closest("input, textarea, select, button, a, [contenteditable], .modal")) return;
      if (document.querySelector(".modal:not([hidden])") || app.anim.active) return;
      const btn = [...document.querySelectorAll("#actions button.btn-primary:not([disabled])")].find((b) => KEY_ACTIONS.includes(b.dataset.action));
      if (btn) { e.preventDefault(); btn.click(); }
    }
  });
  setInterval(updateClock, 500);

  // 重新整理頁面後可以繼續上一場
  const saved = storage.get(STORAGE_KEY);
  if (saved) {
    try {
      const res = await api.get(saved);
      if (res.state.phase !== "game_over") {
        $("resume-row").hidden = false;
        $("btn-resume").onclick = () => enterGame(res.state);
      }
    } catch (e) {
      storage.remove(STORAGE_KEY);
    }
  }
}

// ================================================================ V4.7 放大遊玩（全螢幕）
function isBig() { return $("screen-game").classList.contains("big"); }

/** 依視窗高度計算放大模式的棋盤高度（扣掉頂列與下方操作面板） */
function fitBig() {
  const scr = $("screen-game");
  const top = scr.querySelector(".topbar");
  const ctrl = $("control");
  const used = (top ? top.offsetHeight : 0) + (ctrl ? ctrl.offsetHeight : 0);
  // V5.0：一般版面也依視窗高度決定 3D 場景高度，讓棋盤＋操作面板剛好一個畫面放得下（不必捲動）
  const fit = Math.round(window.innerHeight - used - 48);
  if (fit > 0) scr.style.setProperty("--fit-h", `${fit}px`);
  if (!scr.classList.contains("big")) return;
  const h = window.innerHeight - used - 34;
  scr.style.setProperty("--big-h", `${Math.max(240, Math.round(h))}px`);
}

function setBig(on) {
  const scr = $("screen-game");
  scr.classList.toggle("big", on);
  document.body.classList.toggle("big-mode", on);
  const b = $("btn-big");
  b.setAttribute("aria-pressed", on ? "true" : "false");
  b.title = on ? "還原（Esc）" : "放大遊玩（全螢幕，Esc 還原）";
  b.innerHTML = "";
  b.append(on ? "🗗" : "⛶", el("span", { class: "big-label" }, on ? " 還原" : " 放大"));
  fitBig();
  if (!on) scr.style.removeProperty("--big-h");
}

function initBigMode() {
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  $("btn-big").addEventListener("click", async () => {
    if (isBig()) {
      setBig(false);
      if (fsEl()) { try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* ignore */ } }
      return;
    }
    setBig(true);
    // 支援全螢幕的瀏覽器進入全螢幕；不支援（例如 iPhone Safari）時只在頁面內放大
    const root = document.documentElement;
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (req) { try { await req.call(root); } catch (e) { /* 維持頁面內放大 */ } }
    fitBig();
  });
  const onFs = () => {
    // 按 Esc 離開全螢幕時一起還原
    if (!fsEl() && isBig() && document.body.dataset.fsActive === "1") setBig(false);
    document.body.dataset.fsActive = fsEl() ? "1" : "0";
    fitBig();
  };
  document.addEventListener("fullscreenchange", onFs);
  document.addEventListener("webkitfullscreenchange", onFs);
  window.addEventListener("resize", fitBig);
  window.addEventListener("resize", () => { const b3 = app.board && app.board.board3d; if (b3 && b3.attract) b3.attractShift = window.innerWidth >= 1100 ? 2.6 : 0; });
  if (window.ResizeObserver) new ResizeObserver(fitBig).observe($("control"));
}

function updateMusicButtons() {
  const on = musicEnabled();
  document.querySelectorAll(".btn-music").forEach((b) => {
    b.innerHTML = "";
    b.append(on ? "🎵" : "🔇", el("span", { class: "music-label" }, on ? " 音樂：開" : " 音樂：關"));
    b.setAttribute("aria-pressed", on ? "true" : "false");
    b.setAttribute("aria-label", on ? "背景音樂：開（按一下關閉）" : "背景音樂：關（按一下開啟）");
  });
}

// 測試與除錯用（唯讀）：自動化測試會讀取伺服器狀態與 3D 棋子位置做比對
window.__tfm = {
  get state() { return app.state; },
  get mode() { return app.board ? app.board.mode : null; },
  get board3d() { return app.board ? app.board.board3d : null; },
  get renderCount() { return app.board && app.board.board3d ? app.board.board3d.renderCount || 0 : 0; },
  tokenTiles() {
    const b3 = app.board && app.board.board3d;
    if (!b3) return null;
    const out = {};
    for (const [id, tk] of b3.tokens) out[id] = { tile: tk.tile, moving: tk.moving, visible: tk.group.visible, x: tk.pos.x, z: tk.pos.z };
    return out;
  },
  camInfo() { return app.board && app.board.board3d ? app.board.board3d.camInfo() : null; },
  music() { return musicInfo(); },
  musicOutput() { return _musicOutput(); },
  podiumInfo() {
    const b3 = app.board && app.board.board3d;
    if (!b3) return null;
    let crowns = 0, trophies = 0;
    for (const tk of b3.tokens.values()) { if (tk.rig.crown) crowns++; if (tk.rig.held) trophies++; }
    return { podium: !!b3.performer.podium, crowns, trophies, floatingCard: !!b3.performer.floatingCard, transient: b3.performer.transient.size, tweens: b3.tweens.list.length };
  },
  ownerFlags() {
    const b3 = app.board && app.board.board3d;
    if (!b3) return null;
    const out = {};
    b3.tiles.forEach((t) => { if (t.landmark && t.landmark.userData.flag) out[t.data.index] = t.landmark.userData.flag.visible; });
    return out;
  },
};

init();
