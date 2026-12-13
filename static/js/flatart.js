// V4.5：2D 棋盤的平面插畫。使用與 3D 場景相同的程序化貼圖（textures.js），
// 讓 2D 版與 3D 版的格子、店面、中央展示台、卡槽一致，只是沒有立體感。
// 全部以 Canvas 2D 繪製，不需要 WebGL。
import * as T from "./scene3d/textures.js";

const img = (tex) => (tex && tex.image) || null;

function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt))));
  r = f(r); gg = f(gg); b = f(b);
  return `rgb(${r},${gg},${b})`;
}

/** 準備好畫布（依顯示大小與裝置像素比），回傳 2D context 與邏輯尺寸 */
export function prepCanvas(c, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = c.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  return g;
}

/** 格子：與 3D 格子頂面完全相同的圖（格號、類型圖示、名稱、價格、持有者色帶、×2） */
export function drawTile(c, tile, opts) {
  if (c.width !== 320) { c.width = 320; c.height = 320; }
  T.drawTileLabel(c, tile, opts);
}

// ------------------------------------------------------------------ 店面 / 地標（正面平面圖）
const WALLS = ["#efe6d6", "#e7d3bd", "#d9c3a5", "#c98b74", "#a65a4b", "#b9b2a6"];
const ROOFS = ["#5e4230", "#7c5146", "#5f6b66", "#6f5a4a"];

function fitFont(g, text, maxW, size, weight = 900, font = T.SERIF) {
  let s = size;
  g.font = `${weight} ${s}px ${font}`;
  while (g.measureText(text).width > maxW && s > 6) { s -= 1; g.font = `${weight} ${s}px ${font}`; }
  return s;
}

function sign(g, text, x, y, w, h, { bg = "#f7efe0", fg = "#4a3326", border = "#a65a4b", vertical = false } = {}) {
  g.fillStyle = bg;
  rr(g, x, y, w, h, Math.min(w, h) * 0.18);
  g.fill();
  g.strokeStyle = border;
  g.lineWidth = Math.max(1, Math.min(w, h) * 0.08);
  g.stroke();
  g.fillStyle = fg;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (vertical) {
    const chars = [...text];
    const step = (h * 0.86) / chars.length;
    const s = Math.min(w * 0.72, step * 0.92);
    g.font = `900 ${s}px ${T.SERIF}`;
    chars.forEach((ch, i) => g.fillText(ch, x + w / 2, y + h * 0.07 + step * (i + 0.5)));
  } else {
    fitFont(g, text, w * 0.86, h * 0.62);
    g.fillText(text, x + w / 2, y + h / 2 + h * 0.03);
  }
}

function windows(g, x, y, w, h, cols, frame = "#5e4230") {
  const gw = w / cols;
  for (let i = 0; i < cols; i++) {
    const wx = x + gw * i + gw * 0.18, ww = gw * 0.64;
    g.fillStyle = "#f3ead8";
    g.fillRect(wx, y, ww, h);
    g.strokeStyle = frame;
    g.lineWidth = Math.max(1, ww * 0.08);
    g.strokeRect(wx, y, ww, h);
    g.beginPath(); g.moveTo(wx + ww / 2, y); g.lineTo(wx + ww / 2, y + h); g.moveTo(wx, y + h / 2); g.lineTo(wx + ww, y + h / 2); g.stroke();
  }
}

function lantern(g, x, y, s) {
  g.fillStyle = "#c2412d";
  g.beginPath(); g.ellipse(x, y, s * 0.42, s * 0.55, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#e9b949";
  g.fillRect(x - s * 0.22, y - s * 0.62, s * 0.44, s * 0.14);
  g.fillRect(x - s * 0.22, y + s * 0.48, s * 0.44, s * 0.14);
}

function flag(g, x, y, s, color) {
  g.strokeStyle = "#5e4230";
  g.lineWidth = Math.max(1, s * 0.08);
  g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - s); g.stroke();
  g.fillStyle = color;
  g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.75, y - s * 0.8); g.lineTo(x, y - s * 0.58); g.closePath(); g.fill();
}

/** 店面（與 3D 街屋相同配色：暖白 / 磚紅牆、木窗、布簾、招牌、紅燈籠） */
function shopHouse(g, w, h, tile) {
  const seed = tile.index * 7 + 3;
  const r = T.rng(seed);
  const wall = WALLS[Math.floor(r() * WALLS.length)];
  const roof = ROOFS[Math.floor(r() * ROOFS.length)];
  const bw = w * 0.9, bx = (w - bw) / 2, top = h * 0.12, bh = h - top;
  // 山牆
  g.fillStyle = wall;
  g.beginPath();
  g.moveTo(bx, top + bh * 0.16);
  g.lineTo(bx + bw * 0.2, top + bh * 0.16);
  g.quadraticCurveTo(bx + bw / 2, top - bh * 0.06, bx + bw * 0.8, top + bh * 0.16);
  g.lineTo(bx + bw, top + bh * 0.16);
  g.lineTo(bx + bw, h);
  g.lineTo(bx, h);
  g.closePath();
  g.fill();
  g.strokeStyle = shade(wall.startsWith("#") ? wall : "#efe6d6", -0.25);
  g.lineWidth = Math.max(1, w * 0.02);
  g.stroke();
  // 圓窗裝飾
  g.strokeStyle = "#a65a4b";
  g.lineWidth = Math.max(1, w * 0.025);
  g.beginPath(); g.arc(bx + bw / 2, top + bh * 0.12, Math.min(bw, bh) * 0.05, 0, Math.PI * 2); g.stroke();
  // 二樓窗
  windows(g, bx + bw * 0.08, top + bh * 0.24, bw * 0.84, bh * 0.2, bw > bh * 0.9 ? 3 : 2);
  // 招牌
  sign(g, tile.short, bx + bw * 0.08, top + bh * 0.5, bw * 0.84, bh * 0.15);
  // 布簾 / 雨遮
  const ay = top + bh * 0.68, ah = bh * 0.07;
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    g.fillStyle = i % 2 ? "#f2e6cf" : "#a65a4b";
    g.fillRect(bx + (bw / stripes) * i, ay, bw / stripes + 0.5, ah);
  }
  // 店門
  g.fillStyle = roof;
  g.fillRect(bx + bw * 0.3, ay + ah, bw * 0.4, h - ay - ah);
  g.fillStyle = "rgba(255,240,210,0.55)";
  g.fillRect(bx + bw * 0.34, ay + ah + bh * 0.03, bw * 0.32, (h - ay - ah) * 0.7);
  // 紅燈籠
  lantern(g, bx + bw * 0.14, ay + ah + bh * 0.08, Math.min(bw, bh) * 0.1);
  lantern(g, bx + bw * 0.86, ay + ah + bh * 0.08, Math.min(bw, bh) * 0.1);
}

function pavilion(g, w, h, name, roof = "#5f6b66", wall = "#a65a4b") {
  const bw = w * 0.86, bx = (w - bw) / 2;
  const y0 = h * 0.18;
  // 上層屋頂（燕尾）
  const roofLayer = (y, wid, th) => {
    const x = (w - wid) / 2;
    g.fillStyle = roof;
    g.beginPath();
    g.moveTo(x - wid * 0.06, y - th * 0.5);
    g.quadraticCurveTo(w / 2, y + th * 0.25, x + wid * 1.06, y - th * 0.5);
    g.lineTo(x + wid * 0.92, y + th * 0.5);
    g.lineTo(x + wid * 0.08, y + th * 0.5);
    g.closePath();
    g.fill();
  };
  roofLayer(y0, bw * 0.7, h * 0.12);
  g.fillStyle = wall;
  g.fillRect(w / 2 - bw * 0.26, y0 + h * 0.06, bw * 0.52, h * 0.16);
  roofLayer(y0 + h * 0.27, bw, h * 0.13);
  g.fillStyle = wall;
  g.fillRect(bx + bw * 0.08, y0 + h * 0.34, bw * 0.84, h - y0 - h * 0.34);
  // 柱子
  g.fillStyle = shade(wall, -0.3);
  for (let i = 0; i < 4; i++) g.fillRect(bx + bw * (0.12 + i * 0.25), y0 + h * 0.34, bw * 0.04, h - y0 - h * 0.34);
  sign(g, name, bx + bw * 0.24, y0 + h * 0.4, bw * 0.52, h * 0.14, { bg: "#2f3b36", fg: "#e9cf8f", border: "#c9a24b" });
  lantern(g, bx + bw * 0.16, y0 + h * 0.46, Math.min(bw, h) * 0.08);
  lantern(g, bx + bw * 0.84, y0 + h * 0.46, Math.min(bw, h) * 0.08);
}

function fort(g, w, h, name) {
  const bw = w * 0.88, bx = (w - bw) / 2, y0 = h * 0.3;
  g.fillStyle = "#b5654f";
  g.fillRect(bx, y0, bw, h - y0);
  // 城垛
  const n = 6;
  for (let i = 0; i < n; i++) if (i % 2 === 0) g.fillRect(bx + (bw / n) * i, y0 - h * 0.08, bw / n, h * 0.08);
  // 白色瞭望塔
  g.fillStyle = "#efe6d6";
  g.fillRect(w / 2 - bw * 0.14, h * 0.08, bw * 0.28, y0 - h * 0.08);
  g.fillStyle = "#a65a4b";
  g.beginPath(); g.moveTo(w / 2 - bw * 0.18, h * 0.1); g.lineTo(w / 2, h * 0.0); g.lineTo(w / 2 + bw * 0.18, h * 0.1); g.closePath(); g.fill();
  sign(g, name, bx + bw * 0.18, y0 + (h - y0) * 0.3, bw * 0.64, (h - y0) * 0.3);
}

function market(g, w, h, name, seed) {
  const r = T.rng(seed);
  const n = w > h ? 3 : 2;
  const sw = w / n;
  for (let i = 0; i < n; i++) {
    const x = sw * i + sw * 0.06, ww = sw * 0.88;
    const col = ["#a65a4b", "#6f8b74", "#c9a24b", "#8fa3b8"][Math.floor(r() * 4)];
    // 攤位棚子
    for (let k = 0; k < 4; k++) {
      g.fillStyle = k % 2 ? "#f2e6cf" : col;
      g.fillRect(x + (ww / 4) * k, h * 0.3, ww / 4 + 0.5, h * 0.14);
    }
    g.fillStyle = "#8a6345";
    g.fillRect(x + ww * 0.04, h * 0.44, ww * 0.06, h * 0.56);
    g.fillRect(x + ww * 0.9, h * 0.44, ww * 0.06, h * 0.56);
    g.fillStyle = "#d9c3a5";
    g.fillRect(x, h * 0.72, ww, h * 0.14);
    // 食物
    for (let k = 0; k < 3; k++) {
      g.fillStyle = ["#e9b949", "#f3ead8", "#c98b74"][k];
      g.beginPath(); g.arc(x + ww * (0.25 + k * 0.25), h * 0.7, Math.min(ww, h) * 0.06, 0, Math.PI * 2); g.fill();
    }
  }
  sign(g, name, w * 0.18, h * 0.06, w * 0.64, h * 0.2);
}

function lanternArch(g, w, h, name) {
  g.fillStyle = "#7f4136";
  g.fillRect(w * 0.08, h * 0.2, w * 0.08, h * 0.8);
  g.fillRect(w * 0.84, h * 0.2, w * 0.08, h * 0.8);
  g.fillStyle = "#5e4230";
  g.fillRect(w * 0.04, h * 0.16, w * 0.92, h * 0.08);
  sign(g, name, w * 0.24, h * 0.02, w * 0.52, h * 0.16, { bg: "#a65a4b", fg: "#fbe9c0", border: "#5e4230" });
  // 燈籠串
  g.strokeStyle = "#5e4230";
  g.lineWidth = 1;
  g.beginPath(); g.moveTo(w * 0.12, h * 0.34); g.quadraticCurveTo(w / 2, h * 0.5, w * 0.88, h * 0.34); g.stroke();
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const x = w * 0.12 + (w * 0.76) * t;
    const y = h * 0.34 + Math.sin(t * Math.PI) * h * 0.11 + h * 0.06;
    lantern(g, x, y, Math.min(w, h) * 0.09);
  }
}

function station(g, w, h) {
  const bw = w * 0.9, bx = (w - bw) / 2, y0 = h * 0.3;
  g.fillStyle = "#efe6d6";
  g.fillRect(bx, y0, bw, h - y0);
  g.fillStyle = "#5f6b66";
  g.beginPath(); g.moveTo(bx - bw * 0.04, y0); g.lineTo(w / 2, h * 0.08); g.lineTo(bx + bw * 1.04, y0); g.closePath(); g.fill();
  // 時鐘
  g.fillStyle = "#fbf6ec";
  g.beginPath(); g.arc(w / 2, h * 0.22, Math.min(bw, h) * 0.08, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#3b2e25"; g.lineWidth = 1;
  g.stroke();
  windows(g, bx + bw * 0.06, y0 + (h - y0) * 0.36, bw * 0.88, (h - y0) * 0.36, 4);
  sign(g, "臺南車站", bx + bw * 0.16, y0 + (h - y0) * 0.06, bw * 0.68, (h - y0) * 0.24);
}

function restStop(g, w, h) {
  g.fillStyle = "#8a6345";
  g.fillRect(w * 0.12, h * 0.36, w * 0.06, h * 0.64);
  g.fillRect(w * 0.82, h * 0.36, w * 0.06, h * 0.64);
  for (let k = 0; k < 6; k++) {
    g.fillStyle = k % 2 ? "#f2e6cf" : "#8a9e8c";
    g.fillRect(w * 0.06 + (w * 0.88 / 6) * k, h * 0.26, w * 0.88 / 6 + 0.5, h * 0.14);
  }
  g.fillStyle = "#d9c3a5";
  g.fillRect(w * 0.16, h * 0.7, w * 0.68, h * 0.12);
  T.drawIcon(g, "rest", w / 2, h * 0.56, Math.min(w, h) * 0.24, "#7f6a55");
  sign(g, "休息站", w * 0.22, h * 0.04, w * 0.56, h * 0.18);
}

function blueprintWall(g, w, h) {
  const bp = img(T.blueprintTexture());
  g.fillStyle = "#2f5d8a";
  g.fillRect(w * 0.04, h * 0.14, w * 0.92, h * 0.86);
  if (bp) g.drawImage(bp, w * 0.08, h * 0.2, w * 0.84, h * 0.6);
  sign(g, "藍晒圖", w * 0.22, h * 0.02, w * 0.56, h * 0.18, { bg: "#f6efe1", fg: "#2f5d8a", border: "#2f5d8a" });
}

function taskCorner(g, w, h, kind) {
  const col = kind === "task" ? "#6f8b74" : "#a65a4b";
  g.fillStyle = shade(col, 0.55);
  g.fillRect(w * 0.12, h * 0.34, w * 0.76, h * 0.66);
  g.fillStyle = col;
  g.beginPath(); g.moveTo(w * 0.06, h * 0.36); g.lineTo(w / 2, h * 0.16); g.lineTo(w * 0.94, h * 0.36); g.closePath(); g.fill();
  T.drawIcon(g, kind, w / 2, h * 0.64, Math.min(w, h) * 0.32, col);
  sign(g, kind === "task" ? "美食任務" : "美食事件", w * 0.16, h * 0.0, w * 0.68, h * 0.17, { fg: col, border: col });
}

/** 依格子畫出外側的店面 / 地標（與 3D 街景對應）；owner 有值時插上持有者旗子 */
export function drawBuilding(c, w, h, tile, ownerColor) {
  const g = prepCanvas(c, w, h);
  const vertical = h > w * 1.5;
  // 直式窄格（左右兩側）：建築畫在中間，維持正立
  let bw = w, bh = h, ox = 0, oy = 0;
  if (vertical) { bh = Math.min(h, w * 1.25); oy = (h - bh) / 2; }
  g.save();
  g.translate(ox, oy);
  switch (tile.index) {
    case 0: station(g, bw, bh); break;
    case 4: pavilion(g, bw, bh, "赤崁樓"); break;
    case 6: market(g, bw, bh, "國華街", 6); break;
    case 8: pavilion(g, bw, bh, "孔廟", "#7c5146"); break;
    case 10: fort(g, bw, bh, "安平古堡"); break;
    case 12: restStop(g, bw, bh); break;
    case 15: pavilion(g, bw, bh, "水仙宮", "#7c5146"); break;
    case 18: lanternArch(g, bw, bh, "神農街"); break;
    case 19: market(g, bw, bh, "伴手禮", 19); break;
    case 20: blueprintWall(g, bw, bh); break;
    default:
      if (tile.type === "store") shopHouse(g, bw, bh, tile);
      else if (tile.type === "task" || tile.type === "event") taskCorner(g, bw, bh, tile.type);
      break;
  }
  if (ownerColor) flag(g, bw * 0.84, bh * 0.3, Math.min(bw, bh) * 0.28, ownerColor);
  g.restore();
}

// ------------------------------------------------------------------ 中央展示台（與 3D 相同：桌上四道美食、銅錢、骰子、印章、地契，兩側卡槽，地面標題）
function plate(g, x, y, r, food) {
  g.fillStyle = "rgba(0,0,0,0.12)";
  g.beginPath(); g.ellipse(x + r * 0.06, y + r * 0.1, r, r * 0.92, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fbf6ec";
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#8fa3b8"; g.lineWidth = Math.max(1, r * 0.06);
  g.beginPath(); g.arc(x, y, r * 0.84, 0, Math.PI * 2); g.stroke();
  switch (food) {
    case "小籠包": // 竹蒸籠 + 小籠包
      g.fillStyle = "#c8a46a"; g.beginPath(); g.arc(x, y, r * 0.78, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#f6efe1";
      for (const [dx, dy] of [[-0.3, -0.25], [0.3, -0.25], [0, 0.05], [-0.3, 0.35], [0.3, 0.35]]) {
        g.beginPath(); g.arc(x + dx * r, y + dy * r, r * 0.22, 0, Math.PI * 2); g.fill();
      }
      break;
    case "碗粿":
      g.fillStyle = "#8a5a3c"; g.beginPath(); g.arc(x, y, r * 0.6, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#e9b949"; g.beginPath(); g.arc(x, y, r * 0.2, 0, Math.PI * 2); g.fill();
      break;
    case "蝦捲":
      g.fillStyle = "#d99a4e";
      for (let i = 0; i < 3; i++) { rr(g, x - r * 0.55, y - r * 0.42 + i * r * 0.3, r * 1.1, r * 0.22, r * 0.11); g.fill(); }
      break;
    default: // 牛肉湯
      g.fillStyle = "#c98b74"; g.beginPath(); g.arc(x, y, r * 0.66, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#e7a99a";
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(x + Math.cos(i * 1.6) * r * 0.3, y + Math.sin(i * 1.6) * r * 0.3, r * 0.2, r * 0.12, i, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = "#7f9a84"; for (let i = 0; i < 5; i++) g.fillRect(x - r * 0.1 + i * r * 0.06, y - r * 0.05, r * 0.05, r * 0.05);
  }
}

function coins(g, x, y, r, n) {
  const face = img(T.coinFaceTexture());
  for (let i = 0; i < n; i++) {
    const cx = x + (i % 2) * r * 0.25, cy = y - i * r * 0.18;
    g.fillStyle = "#8f6a2c";
    g.beginPath(); g.arc(cx, cy + r * 0.12, r, 0, Math.PI * 2); g.fill();
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#c9a24b"; g.fillRect(cx - r, cy - r, r * 2, r * 2);
    if (face) { g.globalAlpha = 0.55; g.drawImage(face, cx - r, cy - r, r * 2, r * 2); g.globalAlpha = 1; }
    g.restore();
    g.fillStyle = "#6b4c2a";
    g.fillRect(cx - r * 0.22, cy - r * 0.22, r * 0.44, r * 0.44);
  }
}

function drawCardDeck(g, x, y, w, h, kind, label) {
  const back = img(T.cardBackTexture(kind));
  const col = kind === "task" ? "#6f8b74" : "#a65a4b";
  for (let i = 3; i >= 0; i--) {
    g.fillStyle = "rgba(0,0,0,0.12)";
    rr(g, x + i * 2 + 2, y - i * 2 + 3, w, h, w * 0.08); g.fill();
    g.save();
    rr(g, x + i * 2, y - i * 2, w, h, w * 0.08); g.clip();
    if (back) g.drawImage(back, x + i * 2, y - i * 2, w, h); else { g.fillStyle = col; g.fill(); }
    g.restore();
  }
  sign(g, label, x - w * 0.35, y + h + h * 0.14, w * 1.7, h * 0.24, { fg: col, border: col });
}

function deed(g, x, y, w, h, rot) {
  const d = img(T.deedTexture());
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.fillStyle = "rgba(0,0,0,0.15)";
  g.fillRect(-w / 2 + 2, -h / 2 + 3, w, h);
  if (d) g.drawImage(d, -w / 2, -h / 2, w, h);
  g.fillStyle = "#8a6345";
  g.fillRect(-w / 2 - w * 0.06, -h / 2 - h * 0.04, w * 1.12, h * 0.07);
  g.fillRect(-w / 2 - w * 0.06, h / 2 - h * 0.03, w * 1.12, h * 0.07);
  g.restore();
}

/**
 * 中央展示台。dice：最近一次骰子點數（null 時顯示 1）。
 * 橫式：卡槽在左右、桌子在中間、標題在下方；直式：卡槽在上下。
 */
export function drawCenter(c, w, h, dice) {
  const g = prepCanvas(c, w, h);
  const portrait = h > w * 1.1;
  // V5.1 府城美食古地圖（與 3D 棋盤中央相同的圖；直式時轉 90°）
  const map = img(T.foodMapTexture());
  if (map) {
    if (portrait) { g.save(); g.translate(w, 0); g.rotate(Math.PI / 2); g.drawImage(map, 0, 0, h, w); g.restore(); }
    else g.drawImage(map, 0, 0, w, h);
  } else if (img(T.terrazzoTexture())) {
    const tz = img(T.terrazzoTexture());
    const pat = g.createPattern(tz, "repeat");
    g.save(); g.scale(0.5, 0.5); g.fillStyle = pat; g.fillRect(0, 0, w * 2, h * 2); g.restore();
  } else {
    g.fillStyle = "#efe6d6"; g.fillRect(0, 0, w, h);
  }
  const U = Math.min(w / (portrait ? 5 : 7), h / (portrait ? 7 : 3.9));
  // 桌子
  const tw = portrait ? Math.min(w * 0.86, U * 4.2) : Math.min(w * 0.6, U * 4.2);
  const th = portrait ? Math.min(h * 0.44, U * 3.4) : Math.min(h * 0.52, U * 1.9);
  const tx = (w - tw) / 2, ty = portrait ? h * 0.5 - th / 2 : h * 0.42 - th / 2;
  const wood = img(T.woodTexture());
  g.fillStyle = "rgba(0,0,0,0.18)";
  rr(g, tx + 4, ty + 6, tw, th, U * 0.12); g.fill();
  g.save();
  rr(g, tx, ty, tw, th, U * 0.12); g.clip();
  if (wood) { const p = g.createPattern(wood, "repeat"); g.save(); g.translate(tx, ty); g.scale(0.4, 0.4); g.fillStyle = p; g.fillRect(0, 0, tw * 2.5, th * 2.5); g.restore(); }
  else { g.fillStyle = "#8a6345"; g.fillRect(tx, ty, tw, th); }
  g.restore();
  g.strokeStyle = "#5e4230"; g.lineWidth = Math.max(1.5, U * 0.04);
  rr(g, tx, ty, tw, th, U * 0.12); g.stroke();
  // 四道美食（後排）
  const foods = ["小籠包", "碗粿", "蝦捲", "牛肉湯"];
  const pr = Math.min(tw / 11, th / (portrait ? 7 : 4.2));
  foods.forEach((f, i) => {
    let px, py;
    if (portrait) { px = tx + tw * (i % 2 ? 0.72 : 0.28); py = ty + th * (i < 2 ? 0.17 : 0.43); }
    else { px = tx + tw * (0.14 + i * 0.24); py = ty + th * 0.3; }
    plate(g, px, py, pr, f);
    sign(g, f, px - pr * 1.05, py + pr * 1.12, pr * 2.1, pr * 0.62, { border: "#c9a24b", fg: "#5e4230" });
  });
  // 前排：銅錢、骰子、印章、地契
  const fy = portrait ? ty + th * 0.8 : ty + th * 0.76;
  const cr = pr * 0.5;
  coins(g, tx + tw * 0.1, fy, cr, 5);
  coins(g, tx + tw * 0.18, fy + cr * 0.4, cr, 3);
  const dv = Math.max(1, Math.min(6, dice || 1));
  const df = img(T.diceFaceTexture(dv));
  const ds = pr * 1.15;
  const dx = tx + tw * (portrait ? 0.4 : 0.36) - ds / 2, dy = fy - ds / 2;
  g.fillStyle = "rgba(0,0,0,0.2)";
  rr(g, dx + 3, dy + 4, ds, ds, ds * 0.18); g.fill();
  g.save(); rr(g, dx, dy, ds, ds, ds * 0.18); g.clip();
  if (df) g.drawImage(df, dx, dy, ds, ds); else { g.fillStyle = "#fbf6ec"; g.fill(); }
  g.restore();
  // 印章
  g.fillStyle = "#a33f33";
  rr(g, tx + tw * 0.53 - pr * 0.22, fy - pr * 0.3, pr * 0.44, pr * 0.6, pr * 0.1); g.fill();
  g.fillStyle = "#6e2a22";
  g.beginPath(); g.arc(tx + tw * 0.53, fy - pr * 0.36, pr * 0.2, 0, Math.PI * 2); g.fill();
  deed(g, tx + tw * 0.7, fy, pr * 1.0, pr * 1.25, -0.25);
  deed(g, tx + tw * 0.86, fy + pr * 0.1, pr * 0.8, pr * 1.0, 0.35);
  // 卡槽
  const cw = U * 0.82, ch = U * 1.15;
  if (portrait) {
    drawCardDeck(g, w * 0.3 - cw / 2, ty - ch - U * 0.75, cw, ch, "task", "美食任務卡");
    drawCardDeck(g, w * 0.7 - cw / 2, ty - ch - U * 0.75, cw, ch, "event", "美食事件卡");
  } else {
    drawCardDeck(g, tx / 2 - cw / 2, ty + th / 2 - ch / 2 - U * 0.15, cw, ch, "task", "美食任務卡");
    drawCardDeck(g, w - tx / 2 - cw / 2, ty + th / 2 - ch / 2 - U * 0.15, cw, ch, "event", "美食事件卡");
  }
  // 地面標題
  const lw = Math.min(w * 0.7, U * 4.6), lh = lw * 0.14;
  sign(g, "府城美食探索圖", (w - lw) / 2, Math.min(h - lh - 6, ty + th + U * (portrait ? 0.35 : 0.4)), lw, lh, { bg: "#efe6d6", fg: "#7f4136", border: "#c9a24b" });
}

/** V5.1 紅磚人行道圖（2D 棋盤外圈的街道背景） */
export function brickPaveDataURL() {
  try { return T.brickPaveTexture().image.toDataURL("image/png"); } catch (e) { return null; }
}
