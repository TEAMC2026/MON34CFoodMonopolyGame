// 程序化貼圖：全部以 Canvas 繪製，不使用外部圖檔
import * as THREE from "three";

export const FONT = '"Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei","PingFang TC","Heiti TC",sans-serif';
export const SERIF = '"Noto Serif TC","Noto Serif CJK TC","PMingLiU","MingLiU","Songti TC",serif';

// 低飽和莫蘭迪配色
export const PAL = {
  cream: "#efe6d6",
  paper: "#f6efe1",
  brick: "#a65a4b",
  brickDark: "#7f4136",
  greyGreen: "#8a9e8c",
  milkTea: "#c8a98a",
  mist: "#8fa3b8",
  gold: "#c9a24b",
  ink: "#3b2e25",
  wood: "#8a6345",
  woodDark: "#5e4230",
  stone: "#b9b2a6",
};

export const TILE_COLORS = {
  start: "#9fb594",
  store: "#c8a98a",
  task: "#7f9a84",
  event: "#b56d5c",
  fund: "#c9a24b",
  scenic: "#8fa3b8",
  rest: "#a99e8f",
};

export const TYPE_LABEL = {
  start: "起點", store: "美食店", task: "美食任務", event: "美食事件",
  fund: "美食基金", scenic: "景點", rest: "休息站",
};

/** 簡易可重現亂數 */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let maxAniso = 4;
export function setMaxAnisotropy(n) { maxAniso = n; }

function canvas(w, h = w) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function toTexture(c, { repeat = null, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

const cache = new Map();
function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  c.setHSL(hsl.h, hsl.s, Math.min(1, Math.max(0, hsl.l + amt)));
  return "#" + c.getHexString();
}
export { shade };

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ------------------------------------------------------------------ 材質紋理
export function terrazzoTexture() {
  return cached("terrazzo", () => {
    const c = canvas(512);
    const g = c.getContext("2d");
    const r = rng(7);
    g.fillStyle = "#e9e1d2";
    g.fillRect(0, 0, 512, 512);
    const chips = ["#c9b9a1", "#a9968a", "#8e8a80", "#d3c3ab", "#b88a76", "#7f8d84", "#f5efe4"];
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = chips[Math.floor(r() * chips.length)];
      g.globalAlpha = 0.55 + r() * 0.45;
      const x = r() * 512, y = r() * 512, s = 1.5 + r() * r() * 7;
      g.beginPath();
      const n = 5 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, rr = s * (0.6 + r() * 0.6);
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.fill();
    }
    g.globalAlpha = 1;
    return toTexture(c, { repeat: [1, 1] });
  });
}

export function brickTexture(base = "#a65a4b", key = "brick") {
  return cached(key + base, () => {
    const c = canvas(512);
    const g = c.getContext("2d");
    const r = rng(11);
    g.fillStyle = "#cdbfae"; // 灰縫
    g.fillRect(0, 0, 512, 512);
    const bh = 32, bw = 96;
    for (let row = 0; row < 512 / bh; row++) {
      const off = (row % 2) * (bw / 2);
      for (let x = -bw; x < 512 + bw; x += bw) {
        g.fillStyle = shade(base, (r() - 0.5) * 0.12);
        g.fillRect(x + off + 3, row * bh + 3, bw - 6, bh - 6);
        g.fillStyle = "rgba(0,0,0,0.06)";
        g.fillRect(x + off + 3, row * bh + bh - 8, bw - 6, 5);
      }
    }
    // 細微斑點
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.07)";
      g.fillRect(r() * 512, r() * 512, 2, 2);
    }
    return toTexture(c, { repeat: [1, 1] });
  });
}

export function paverTexture() {
  // 地面紅磚人字鋪
  return cached("paver", () => {
    const c = canvas(512);
    const g = c.getContext("2d");
    const r = rng(23);
    g.fillStyle = "#b9a594";
    g.fillRect(0, 0, 512, 512);
    const s = 32;
    for (let y = 0; y < 512; y += s) {
      for (let x = 0; x < 512; x += s * 2) {
        const off = ((y / s) % 2) * s;
        g.fillStyle = shade("#b0776a", (r() - 0.5) * 0.1);
        g.fillRect(x + off + 2, y + 2, s * 2 - 4, s - 4);
      }
    }
    for (let i = 0; i < 3000; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
      g.fillRect(r() * 512, r() * 512, 2, 2);
    }
    return toTexture(c, { repeat: [10, 10] });
  });
}

export function stoneTexture() {
  return cached("stone", () => {
    const c = canvas(512);
    const g = c.getContext("2d");
    const r = rng(31);
    g.fillStyle = "#9c968c";
    g.fillRect(0, 0, 512, 512);
    let y = 0;
    while (y < 512) {
      const h = 60 + r() * 50;
      let x = -r() * 80;
      while (x < 512) {
        const w = 80 + r() * 90;
        g.fillStyle = shade("#bdb6aa", (r() - 0.5) * 0.12);
        roundRect(g, x + 3, y + 3, w - 6, h - 6, 6);
        g.fill();
        x += w;
      }
      y += h;
    }
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)";
      g.fillRect(r() * 512, r() * 512, 2, 2);
    }
    return toTexture(c, { repeat: [6, 6] });
  });
}

export function woodTexture(base = "#8a6345", key = "wood") {
  return cached(key + base, () => {
    const c = canvas(256);
    const g = c.getContext("2d");
    const r = rng(41);
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = r() > 0.5 ? "rgba(255,240,220,0.07)" : "rgba(40,20,10,0.10)";
      g.lineWidth = 1 + r() * 2.5;
      const y0 = r() * 256;
      g.beginPath();
      for (let x = 0; x <= 256; x += 16) g.lineTo(x, y0 + Math.sin(x * 0.03 + i) * 3);
      g.stroke();
    }
    return toTexture(c, { repeat: [1, 1] });
  });
}

export function noiseTexture(key = "noise", scale = 1, contrast = 60) {
  // 毛絨 / 紙纖維用的凹凸貼圖（灰階）
  return cached(key, () => {
    const c = canvas(256);
    const g = c.getContext("2d");
    const img = g.createImageData(256, 256);
    const r = rng(53 + scale);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (r() - 0.5) * contrast * 2;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    // 毛流方向短線
    for (let i = 0; i < 1800; i++) {
      const x = r() * 256, y = r() * 256;
      g.strokeStyle = r() > 0.5 ? "rgba(255,255,255,0.25)" : "rgba(0,0,0,0.25)";
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 3, y + 3 + r() * 4);
      g.stroke();
    }
    return toTexture(c, { repeat: [scale, scale], srgb: false });
  });
}

export function plaidTexture(base, key) {
  return cached("plaid" + key + base, () => {
    const c = canvas(128);
    const g = c.getContext("2d");
    g.fillStyle = base;
    g.fillRect(0, 0, 128, 128);
    const dark = shade(base, -0.14), light = shade(base, 0.18);
    g.globalAlpha = 0.55;
    g.fillStyle = dark;
    for (let i = 0; i < 128; i += 32) { g.fillRect(i, 0, 12, 128); g.fillRect(0, i, 128, 12); }
    g.globalAlpha = 0.6;
    g.fillStyle = light;
    for (let i = 20; i < 128; i += 32) { g.fillRect(i, 0, 2, 128); g.fillRect(0, i, 128, 2); }
    g.globalAlpha = 1;
    return toTexture(c, { repeat: [3, 2] });
  });
}

export function roofTileTexture(base = "#8f5c4f") {
  return cached("roof" + base, () => {
    const c = canvas(256);
    const g = c.getContext("2d");
    g.fillStyle = shade(base, -0.06);
    g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      const grd = g.createLinearGradient(x, 0, x + 16, 0);
      grd.addColorStop(0, shade(base, -0.12));
      grd.addColorStop(0.5, shade(base, 0.1));
      grd.addColorStop(1, shade(base, -0.12));
      g.fillStyle = grd;
      g.fillRect(x, 0, 16, 256);
    }
    for (let y = 0; y < 256; y += 24) {
      g.fillStyle = "rgba(0,0,0,0.12)";
      g.fillRect(0, y, 256, 3);
    }
    return toTexture(c, { repeat: [2, 1] });
  });
}

export function windowTexture(wall = "#e9dfcf", frame = "#5e4230", key = "win") {
  // 上層立面：牆面 + 木框窗 + 窗花
  return cached(key + wall + frame, () => {
    const c = canvas(256);
    const g = c.getContext("2d");
    g.fillStyle = wall;
    g.fillRect(0, 0, 256, 256);
    const r = rng(61);
    for (let i = 0; i < 1200; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.04)";
      g.fillRect(r() * 256, r() * 256, 2, 2);
    }
    const drawWin = (x, y, w, h) => {
      g.fillStyle = frame;
      roundRect(g, x - 6, y - 6, w + 12, h + 12, 4);
      g.fill();
      g.fillStyle = "#cbd2cf";
      g.fillRect(x, y, w, h);
      g.strokeStyle = frame;
      g.lineWidth = 4;
      // 窗花：格子 + 菱形
      for (let i = 1; i < 3; i++) {
        g.beginPath(); g.moveTo(x + (w * i) / 3, y); g.lineTo(x + (w * i) / 3, y + h); g.stroke();
      }
      g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + w, y + h / 2); g.stroke();
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x + w / 2, y + 6); g.lineTo(x + w - 6, y + h / 2); g.lineTo(x + w / 2, y + h - 6); g.lineTo(x + 6, y + h / 2); g.closePath();
      g.stroke();
    };
    drawWin(40, 70, 70, 110);
    drawWin(146, 70, 70, 110);
    g.fillStyle = "rgba(0,0,0,0.12)";
    g.fillRect(0, 230, 256, 26);
    return toTexture(c);
  });
}

export function doorTexture() {
  return cached("door", () => {
    const c = canvas(256);
    const g = c.getContext("2d");
    g.fillStyle = "#5e4230";
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = "#6f4f39";
    for (let i = 0; i < 4; i++) {
      roundRect(g, 14 + i * 60, 18, 48, 220, 4);
      g.fill();
    }
    g.strokeStyle = "rgba(255,230,190,0.18)";
    g.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      g.strokeRect(22 + i * 60, 30, 32, 80);
      g.strokeRect(22 + i * 60, 130, 32, 96);
    }
    // 暖光透出
    g.fillStyle = "rgba(255,215,150,0.35)";
    g.fillRect(126, 18, 4, 220);
    return toTexture(c);
  });
}

// ------------------------------------------------------------------ 圖示（不依賴 emoji 字型）
export function drawIcon(g, type, cx, cy, s, color) {
  g.save();
  g.translate(cx, cy);
  g.scale(s / 100, s / 100);
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = 8;
  g.lineJoin = "round";
  g.lineCap = "round";
  switch (type) {
    case "start": // 火車頭
      roundRect(g, -40, -30, 60, 50, 8); g.fill();
      g.fillRect(10, -50, 18, 30);
      g.beginPath(); g.arc(-25, 30, 12, 0, Math.PI * 2); g.arc(10, 30, 12, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(20, 20); g.lineTo(46, 20); g.lineTo(46, -6); g.closePath(); g.fill();
      break;
    case "store": // 店面屋頂 + 布簾
      g.beginPath(); g.moveTo(-48, -10); g.lineTo(0, -46); g.lineTo(48, -10); g.closePath(); g.fill();
      g.fillRect(-36, -10, 72, 50);
      g.fillStyle = "rgba(255,255,255,0.85)";
      g.fillRect(-12, 10, 24, 30);
      for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(-27 + i * 18, -6, 9, 0, Math.PI); g.fill(); }
      break;
    case "task": // 卷軸
      roundRect(g, -34, -40, 68, 80, 6); g.fill();
      g.fillStyle = "rgba(255,255,255,0.85)";
      for (let i = 0; i < 3; i++) g.fillRect(-22, -22 + i * 18, 44, 7);
      g.fillStyle = color;
      roundRect(g, -44, -48, 88, 14, 7); g.fill();
      roundRect(g, -44, 36, 88, 14, 7); g.fill();
      break;
    case "event": // 卡片 + 星
      g.save(); g.rotate(-0.18); roundRect(g, -30, -42, 60, 84, 8); g.globalAlpha = 0.45; g.fill(); g.restore();
      g.save(); g.rotate(0.12); roundRect(g, -30, -42, 60, 84, 8); g.fill(); g.restore();
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? 9 : 22;
        g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      g.fill();
      break;
    case "fund": // 銅錢
      g.beginPath(); g.arc(0, 0, 44, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.fillRect(-13, -13, 26, 26);
      g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = 4;
      g.beginPath(); g.arc(0, 0, 34, 0, Math.PI * 2); g.stroke();
      break;
    case "scenic": // 樓閣屋簷
      g.beginPath(); g.moveTo(-50, -14); g.quadraticCurveTo(0, -34, 50, -14); g.lineTo(34, -28); g.quadraticCurveTo(0, -50, -34, -28); g.closePath(); g.fill();
      g.fillRect(-30, -14, 60, 8);
      g.fillRect(-26, -6, 8, 44); g.fillRect(18, -6, 8, 44);
      g.beginPath(); g.moveTo(-44, 10); g.quadraticCurveTo(0, -4, 44, 10); g.lineTo(38, 2); g.quadraticCurveTo(0, -10, -38, 2); g.closePath(); g.fill();
      g.fillRect(-40, 38, 80, 8);
      break;
    case "rest": // 茶杯
      roundRect(g, -34, -16, 54, 50, 12); g.fill();
      g.lineWidth = 9; g.beginPath(); g.arc(26, 6, 13, -Math.PI / 2, Math.PI / 2); g.stroke();
      g.lineWidth = 5;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-22 + i * 14, -26); g.quadraticCurveTo(-14 + i * 14, -36, -22 + i * 14, -46); g.stroke(); }
      g.fillRect(-44, 38, 74, 8);
      break;
    default:
      break;
  }
  g.restore();
}

/** 前進方向箭頭（棋盤路線） */
function drawChevron(g, x, y, dir, color) {
  g.save();
  g.translate(x, y);
  g.rotate(dir);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(-10, -12); g.lineTo(6, 0); g.lineTo(-10, 12); g.lineTo(-4, 0); g.closePath();
  g.fill();
  g.restore();
}

/**
 * 格子頂面標籤：格號、類型圖示、名稱、價格 / 金額、持有者色帶
 * tile: board_data 的格子；opts: {ownerColor, ownerName, boost, dir}
 */
export function drawTileLabel(c, tile, opts = {}) {
  const S = c.width;
  const g = c.getContext("2d");
  const k = S / 256;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, S, S);
  g.scale(k, k);
  const type = tile.type;
  const col = TILE_COLORS[type];
  // 紙面
  g.fillStyle = type === "store" ? "#f7f0e2" : shade(col, 0.33);
  roundRect(g, 6, 6, 244, 244, 22);
  g.fill();
  // 類型色帶 / 持有者色帶
  g.fillStyle = opts.ownerColor || col;
  roundRect(g, 6, 6, 244, opts.ownerColor ? 50 : 40, 22);
  g.fill();
  g.fillRect(6, 30, 244, opts.ownerColor ? 26 : 16);
  // 格號
  g.fillStyle = "#fffaf0";
  g.font = `900 30px ${FONT}`;
  g.textBaseline = "middle";
  g.textAlign = "left";
  g.fillText(String(tile.index), 18, 29);
  // 類型 / 持有者
  g.textAlign = "right";
  g.font = `800 ${opts.ownerName ? 22 : 21}px ${FONT}`;
  const right = opts.ownerName ? `${opts.ownerName}的店` : TYPE_LABEL[type];
  g.fillText(fitText(g, right, 165), 238, 30);
  // 圖示（V5.1：店家改為招牌美食插畫）
  if (type === "store" && tile.food) drawFood(g, tile.food, 128, 90, 100);
  else drawIcon(g, type, 128, 92, 54, shade(col, -0.1));
  // 名稱
  g.fillStyle = "#3b2e25";
  g.textAlign = "center";
  const name = tile.short;
  let size = name.length <= 4 ? 46 : 40;
  g.font = `900 ${size}px ${FONT}`;
  while (g.measureText(name).width > 226 && size > 24) { size -= 2; g.font = `900 ${size}px ${FONT}`; }
  g.fillText(name, 128, 156);
  // 價格 / 金額
  let sub = "";
  if (type === "store") sub = `$${tile.price.toLocaleString("en-US")}`;
  else if (type === "fund" || type === "scenic") sub = (tile.amount > 0 ? "+" : "−") + `$${Math.abs(tile.amount)}`;
  else if (type === "start") sub = "+$500";
  else sub = TYPE_LABEL[type];
  g.font = `800 32px ${FONT}`;
  g.fillStyle = type === "store" ? "#7f4136" : (tile.amount < 0 ? "#7f4136" : "#4d6b52");
  if (type === "task" || type === "event" || type === "rest") g.fillStyle = "#5d5046";
  g.fillText(sub, 128, 204);
  if (opts.boost) {
    g.fillStyle = PAL.gold;
    roundRect(g, 176, 182, 66, 42, 12);
    g.fill();
    g.fillStyle = "#fff";
    g.font = `900 28px ${FONT}`;
    g.fillText("×2", 209, 204);
  }
  // 路線箭頭
  if (opts.dir !== undefined) drawChevron(g, 26, 228, opts.dir, "rgba(59,46,37,0.35)");
  // 邊框
  g.strokeStyle = opts.ownerColor || "rgba(90,66,48,0.45)";
  g.lineWidth = opts.ownerColor ? 10 : 4;
  roundRect(g, 8, 8, 240, 240, 20);
  g.stroke();
  g.setTransform(1, 0, 0, 1, 0, 0);
}

export function fitText(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t + "…";
}

export function tileLabelTexture(tile, opts) {
  const c = canvas(256);
  drawTileLabel(c, tile, opts);
  const t = toTexture(c);
  t.userData = { canvas: c };
  return t;
}

/** 招牌：暖白底、深棕字、磚紅邊 */
export function signTexture(text, { w = 512, h = 128, bg = "#f7efe0", fg = "#4a3326", border = "#a65a4b", vertical = false, font = SERIF } = {}) {
  return cached(`sign:${text}:${w}:${h}:${bg}:${fg}:${border}:${vertical}`, () => {
    const c = canvas(w, h);
    const g = c.getContext("2d");
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = border;
    g.lineWidth = Math.max(6, Math.min(w, h) * 0.07);
    g.strokeRect(g.lineWidth / 2 + 3, g.lineWidth / 2 + 3, w - g.lineWidth - 6, h - g.lineWidth - 6);
    g.fillStyle = fg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (vertical) {
      const chars = [...text];
      const size = Math.min(w * 0.62, (h * 0.86) / chars.length);
      g.font = `900 ${size}px ${font}`;
      chars.forEach((ch, i) => g.fillText(ch, w / 2, h * 0.07 + size * (i + 0.5) + (h * 0.86 - size * chars.length) / 2));
    } else {
      let size = h * 0.6;
      g.font = `900 ${size}px ${font}`;
      while (g.measureText(text).width > w * 0.88 && size > 10) { size -= 2; g.font = `900 ${size}px ${font}`; }
      g.fillText(text, w / 2, h / 2 + size * 0.04);
    }
    return toTexture(c);
  });
}

/** 卡牌正面（明信片 / 老菜單風） */
export function cardFaceTexture(kind) {
  return cached("card" + kind, () => {
    const c = canvas(256, 360);
    const g = c.getContext("2d");
    const col = kind === "task" ? "#6f8b74" : "#a65a4b";
    g.fillStyle = "#f6eedd";
    g.fillRect(0, 0, 256, 360);
    const r = rng(kind === "task" ? 3 : 5);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(120,90,50,0.06)" : "rgba(255,255,255,0.12)";
      g.fillRect(r() * 256, r() * 360, 2, 1);
    }
    g.strokeStyle = col;
    g.lineWidth = 10;
    roundRect(g, 14, 14, 228, 332, 16);
    g.stroke();
    g.lineWidth = 2;
    roundRect(g, 26, 26, 204, 308, 10);
    g.stroke();
    // 插畫：碗 + 蒸氣
    g.fillStyle = shade(col, 0.25);
    g.beginPath(); g.arc(128, 150, 70, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fbf6ec";
    g.beginPath(); g.moveTo(70, 150); g.quadraticCurveTo(128, 236, 186, 150); g.closePath(); g.fill();
    g.fillStyle = col;
    g.fillRect(66, 144, 124, 10);
    g.strokeStyle = "#fbf6ec";
    g.lineWidth = 6;
    g.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      g.beginPath(); g.moveTo(104 + i * 24, 132); g.quadraticCurveTo(116 + i * 24, 112, 104 + i * 24, 92); g.stroke();
    }
    drawIcon(g, kind === "task" ? "task" : "event", 128, 66, 40, col);
    g.fillStyle = col;
    g.font = `900 34px ${SERIF}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(kind === "task" ? "美食任務卡" : "美食事件卡", 128, 268);
    g.font = `700 18px ${FONT}`;
    g.fillStyle = "#6d5d50";
    g.fillText("府城美食 大富翁", 128, 306);
    return toTexture(c);
  });
}

export function cardBackTexture(kind) {
  return cached("cardback" + kind, () => {
    const c = canvas(128, 180);
    const g = c.getContext("2d");
    const col = kind === "task" ? "#6f8b74" : "#a65a4b";
    g.fillStyle = col;
    g.fillRect(0, 0, 128, 180);
    g.strokeStyle = "rgba(255,248,232,0.6)";
    g.lineWidth = 3;
    roundRect(g, 10, 10, 108, 160, 10); g.stroke();
    for (let y = 22; y < 170; y += 16) for (let x = 22; x < 118; x += 16) {
      g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.stroke();
    }
    return toTexture(c);
  });
}

export function diceFaceTexture(n) {
  return cached("dice" + n, () => {
    const c = canvas(128);
    const g = c.getContext("2d");
    g.fillStyle = "#f3ead8";
    g.fillRect(0, 0, 128, 128);
    const r = rng(n + 90);
    for (let i = 0; i < 300; i++) {
      g.fillStyle = "rgba(140,100,60,0.05)";
      g.fillRect(r() * 128, r() * 128, 3, 1);
    }
    const spots = {
      1: [[64, 64]], 2: [[36, 36], [92, 92]], 3: [[34, 34], [64, 64], [94, 94]],
      4: [[36, 36], [92, 36], [36, 92], [92, 92]], 5: [[34, 34], [94, 34], [64, 64], [34, 94], [94, 94]],
      6: [[36, 30], [92, 30], [36, 64], [92, 64], [36, 98], [92, 98]],
    }[n];
    for (const [x, y] of spots) {
      g.fillStyle = n === 1 ? "#a33f33" : "#6b3a2c";
      g.beginPath(); g.arc(x, y, n === 1 ? 17 : 11.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(255,255,255,0.18)";
      g.beginPath(); g.arc(x - 3, y - 3, 4, 0, Math.PI * 2); g.fill();
    }
    return toTexture(c);
  });
}

export function coinFaceTexture() {
  return cached("coinface", () => {
    const c = canvas(256);
    const g = c.getContext("2d");
    g.fillStyle = "#808080";
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = "#e0e0e0";
    g.lineWidth = 14;
    g.beginPath(); g.arc(128, 128, 112, 0, Math.PI * 2); g.stroke();
    g.strokeRect(84, 84, 88, 88);
    g.fillStyle = "#dcdcdc";
    g.font = `900 46px ${SERIF}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("府", 128, 52); g.fillText("城", 128, 206); g.fillText("通", 206, 128); g.fillText("寶", 50, 128);
    const r = rng(77);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)";
      g.fillRect(r() * 256, r() * 256, 2, 2);
    }
    return toTexture(c, { srgb: false });
  });
}

export function deedTexture() {
  return cached("deed", () => {
    const c = canvas(256, 320);
    const g = c.getContext("2d");
    g.fillStyle = "#efe0bd";
    g.fillRect(0, 0, 256, 320);
    const r = rng(88);
    for (let i = 0; i < 2000; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(140,100,50,0.07)" : "rgba(255,255,255,0.12)";
      g.fillRect(r() * 256, r() * 320, 3, 1);
    }
    const grd = g.createRadialGradient(128, 160, 60, 128, 160, 200);
    grd.addColorStop(0, "rgba(0,0,0,0)");
    grd.addColorStop(1, "rgba(120,80,30,0.25)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 256, 320);
    g.fillStyle = "#4a3326";
    g.font = `900 60px ${SERIF}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("地契", 128, 64);
    g.fillStyle = "rgba(74,51,38,0.55)";
    for (let i = 0; i < 6; i++) g.fillRect(40, 116 + i * 24, 176 - (i % 3) * 22, 6);
    g.fillStyle = "#a33f33";
    roundRect(g, 150, 228, 72, 72, 8);
    g.fill();
    g.fillStyle = "#efe0bd";
    g.font = `900 30px ${SERIF}`;
    g.fillText("府", 186, 248); g.fillText("城", 186, 282);
    return toTexture(c);
  });
}

export function blueprintTexture() {
  return cached("blueprint", () => {
    const c = canvas(256, 128);
    const g = c.getContext("2d");
    g.fillStyle = "#6f8aa6";
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 3;
    g.strokeRect(30, 40, 60, 60);
    g.beginPath(); g.moveTo(30, 40); g.lineTo(60, 16); g.lineTo(90, 40); g.stroke();
    g.strokeRect(110, 30, 40, 70);
    g.beginPath(); g.moveTo(170, 100); g.lineTo(170, 50); g.lineTo(230, 50); g.lineTo(230, 100); g.stroke();
    g.beginPath(); g.arc(200, 50, 30, Math.PI, 0); g.stroke();
    g.setLineDash([4, 6]);
    g.beginPath(); g.moveTo(10, 110); g.lineTo(246, 110); g.stroke();
    return toTexture(c);
  });
}

/** 天空漸層背景 */
export function skyTexture() {
  return cached("sky", () => {
    const c = canvas(16, 512);
    const g = c.getContext("2d");
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, "#a9bccb");
    grd.addColorStop(0.55, "#d7dcd8");
    grd.addColorStop(1, "#ecdfcb");
    g.fillStyle = grd;
    g.fillRect(0, 0, 16, 512);
    return toTexture(c);
  });
}

/** 接觸陰影（放射漸層） */
export function blobShadowTexture() {
  return cached("blob", () => {
    const c = canvas(128);
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, "rgba(40,25,15,0.55)");
    grd.addColorStop(0.6, "rgba(40,25,15,0.2)");
    grd.addColorStop(1, "rgba(40,25,15,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return toTexture(c);
  });
}

export function ringTexture() {
  return cached("ring", () => {
    const c = canvas(128);
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 30, 64, 64, 62);
    grd.addColorStop(0, "rgba(255,255,255,0)");
    grd.addColorStop(0.55, "rgba(255,255,255,1)");
    grd.addColorStop(0.75, "rgba(255,255,255,0.6)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    return toTexture(c);
  });
}

/** 玩家順位徽章（永遠面向鏡頭的 Sprite 用） */
export function seatBadgeTexture(seat, color, name) {
  const c = canvas(256, 96);
  const g = c.getContext("2d");
  g.fillStyle = "rgba(251,246,236,0.95)";
  roundRect(g, 4, 8, 248, 80, 40);
  g.fill();
  g.strokeStyle = color;
  g.lineWidth = 7;
  roundRect(g, 4, 8, 248, 80, 40);
  g.stroke();
  g.fillStyle = color;
  g.beginPath(); g.arc(48, 48, 32, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fff";
  g.font = `900 40px ${FONT}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(seat), 48, 50);
  g.fillStyle = "#3b2e25";
  g.font = `800 36px ${FONT}`;
  g.textAlign = "left";
  g.fillText(fitText(g, name, 160), 92, 50);
  return toTexture(c);
}

// ======================================================================
// V5.1 府城美食風格：店家招牌美食插畫、府城美食古地圖、紅磚人字鋪面、花磚
// ======================================================================
const INK = "#5a3e2e";

function ell(g, x, y, rx, ry, fill, stroke, lw = 2.2) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}

/** 碗（3/4 視角）：碗身 + 碗口；回傳碗口中心與半徑，讓呼叫者畫內容物 */
function foodBowl(g, { cx = 0, cy = 4, rx = 40, ry = 13, depth = 30, body = "#f6f1e7", band = "#5b7f93", foot = true } = {}) {
  g.beginPath();
  g.moveTo(cx - rx, cy);
  g.bezierCurveTo(cx - rx, cy + depth * 0.9, cx - rx * 0.45, cy + depth, cx, cy + depth);
  g.bezierCurveTo(cx + rx * 0.45, cy + depth, cx + rx, cy + depth * 0.9, cx + rx, cy);
  g.closePath();
  g.fillStyle = body;
  g.fill();
  // 碗身花紋帶
  g.save();
  g.clip();
  g.strokeStyle = band;
  g.lineWidth = 3;
  g.beginPath();
  g.ellipse(cx, cy + depth * 0.42, rx * 0.98, ry * 0.9, 0, 0.15, Math.PI - 0.15);
  g.stroke();
  g.lineWidth = 1.6;
  for (let i = -3; i <= 3; i++) {
    g.beginPath();
    g.arc(cx + i * rx * 0.24, cy + depth * 0.62, 3, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 2.2;
  g.beginPath();
  g.moveTo(cx - rx, cy);
  g.bezierCurveTo(cx - rx, cy + depth * 0.9, cx - rx * 0.45, cy + depth, cx, cy + depth);
  g.bezierCurveTo(cx + rx * 0.45, cy + depth, cx + rx, cy + depth * 0.9, cx + rx, cy);
  g.stroke();
  if (foot) {
    g.fillStyle = shade(body, -0.12);
    g.beginPath();
    g.ellipse(cx, cy + depth + 2, rx * 0.32, 4, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  ell(g, cx, cy, rx, ry, body, INK);
  return { cx, cy, rx: rx * 0.88, ry: ry * 0.78 };
}

function steam(g, xs, y0) {
  g.strokeStyle = "rgba(120,100,90,0.55)";
  g.lineWidth = 2.4;
  g.lineCap = "round";
  for (const x of xs) {
    g.beginPath();
    g.moveTo(x, y0);
    g.bezierCurveTo(x - 6, y0 - 7, x + 6, y0 - 12, x, y0 - 20);
    g.stroke();
  }
}

function dots(g, n, cx, cy, rx, ry, color, r = 2.2, seed = 1) {
  const rr = rng(seed);
  g.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = rr() * Math.PI * 2, d = Math.sqrt(rr());
    g.beginPath();
    g.arc(cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, r, 0, Math.PI * 2);
    g.fill();
  }
}

/** 依招牌美食畫出小吃插畫（座標以 100×100 為單位，中心在 cx, cy） */
export function drawFood(g, food, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s / 100, s / 100);
  g.lineJoin = "round";
  g.lineCap = "round";
  const f = String(food || "");
  if (f.includes("牛肉湯")) {
    const b = foodBowl(g, { band: "#5b7f93" });
    ell(g, b.cx, b.cy, b.rx, b.ry, "#c9935e");
    for (const [x, y, r] of [[-16, -1, 0.3], [2, -4, -0.2], [17, 1, 0.5], [-4, 4, 0.1]]) {
      g.save(); g.translate(b.cx + x, b.cy + y); g.rotate(r);
      ell(g, 0, 0, 11, 4.6, "#e79c94", "#a85a50", 1.4);
      g.restore();
    }
    dots(g, 10, b.cx, b.cy, b.rx * 0.8, b.ry * 0.7, "#e2c35a", 1.4, 3);   // 薑絲
    dots(g, 8, b.cx, b.cy, b.rx * 0.8, b.ry * 0.7, "#6f9a5b", 1.8, 7);    // 蔥花
    steam(g, [-14, 0, 14], -12);
  } else if (f.includes("擔仔麵")) {
    const b = foodBowl(g, { rx: 34, ry: 11, depth: 26, band: "#a65a4b" });
    ell(g, b.cx, b.cy, b.rx, b.ry, "#b9814a");
    g.strokeStyle = "#f0d58a"; g.lineWidth = 2.2;
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.ellipse(b.cx + i * 3.5, b.cy, 7, 3, 0.4, 0, Math.PI * 1.6); g.stroke(); }
    ell(g, b.cx - 6, b.cy - 2, 6, 3, "#6b3d26");                               // 肉燥
    g.strokeStyle = "#e07b4a"; g.lineWidth = 4.5;                               // 蝦子
    g.beginPath(); g.arc(b.cx + 10, b.cy - 1, 6, Math.PI * 0.9, Math.PI * 2.2); g.stroke();
    dots(g, 6, b.cx, b.cy, b.rx * 0.8, b.ry * 0.6, "#6f9a5b", 1.6, 9);
    // 擔仔（扁擔）上的燈籠
    ell(g, 30, -22, 7, 9, "#c0503c", INK, 1.6);
    g.fillStyle = "#e9b949"; g.fillRect(26, -32, 8, 3); g.fillRect(26, -14, 8, 3);
    steam(g, [-8, 6], -10);
  } else if (f.includes("蝦捲")) {
    ell(g, 0, 10, 44, 18, "#f6f1e7", INK);
    ell(g, 0, 10, 38, 14, null, "#8fa3b8", 1.6);
    for (const [x, y] of [[-14, 2], [0, 8], [14, 14]]) {
      g.save(); g.translate(x, y); g.rotate(-0.35);
      g.fillStyle = "#d9963f"; roundRect(g, -19, -6.5, 38, 13, 6.5); g.fill();
      g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
      g.strokeStyle = "rgba(140,80,30,0.6)"; g.lineWidth = 1.4;
      for (let k = -12; k <= 12; k += 6) { g.beginPath(); g.moveTo(k, -5); g.lineTo(k + 3, 5); g.stroke(); }
      g.restore();
    }
    ell(g, 28, -6, 7, 3.5, "#f2a6a0", "#b9645c", 1.2);                          // 薑片
    ell(g, -30, -4, 5, 3, "#9cc46a", "#5f8a3c", 1.2);                           // 芥末
  } else if (f.includes("碗粿")) {
    const b = foodBowl(g, { rx: 32, ry: 11, depth: 22, body: "#e9dcc4", band: "#8a6345" });
    ell(g, b.cx, b.cy, b.rx, b.ry, "#9b6a43");
    ell(g, b.cx + 4, b.cy - 1, 8, 4, "#f2c94c", "#b88a2a", 1.2);                // 蛋黃
    ell(g, b.cx - 9, b.cy + 1, 6, 3, "#6b3d26");                                // 肉
    g.fillStyle = "rgba(60,30,20,0.45)";                                        // 醬汁
    g.beginPath(); g.ellipse(b.cx, b.cy + 1, b.rx * 0.7, b.ry * 0.5, 0, 0, Math.PI * 2); g.fill();
    g.save(); g.translate(20, -16); g.rotate(0.6);                              // 竹片
    g.fillStyle = "#d8b77a"; roundRect(g, -3, -20, 6, 40, 3); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
    g.restore();
  } else if (f.includes("鹹粥")) {
    const b = foodBowl(g, { band: "#5b7f93" });
    ell(g, b.cx, b.cy, b.rx, b.ry, "#efe7d4");
    dots(g, 30, b.cx, b.cy, b.rx * 0.85, b.ry * 0.75, "#fffaf0", 1.6, 4);       // 米粒
    for (const [x, y] of [[-12, 0], [8, -2]]) {                                 // 虱目魚肚
      ell(g, b.cx + x, b.cy + y, 11, 5, "#f7f3ea", "#8d97a0", 1.6);
      g.strokeStyle = "#9aa6ae"; g.lineWidth = 2; g.beginPath(); g.ellipse(b.cx + x, b.cy + y, 11, 5, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    }
    ell(g, b.cx + 18, b.cy + 3, 5, 3, "#a9a39a", "#6d665e", 1.2);               // 蚵仔
    dots(g, 8, b.cx, b.cy, b.rx * 0.8, b.ry * 0.7, "#6f9a5b", 1.8, 11);
    steam(g, [-10, 8], -12);
  } else if (f.includes("豆花")) {
    const b = foodBowl(g, { rx: 34, ry: 11, depth: 24, body: "#f6f1e7", band: "#b0826b" });
    ell(g, b.cx, b.cy, b.rx, b.ry, "#c98a4b");                                  // 糖水
    ell(g, b.cx - 4, b.cy - 1, b.rx * 0.6, b.ry * 0.6, "#fbf6e8", "#e2d4b8", 1.2);
    dots(g, 7, b.cx + 6, b.cy, b.rx * 0.5, b.ry * 0.5, "#d9a066", 2.6, 5);     // 花生
    dots(g, 5, b.cx - 10, b.cy, b.rx * 0.4, b.ry * 0.4, "#7a2f2a", 2.4, 6);    // 紅豆
    g.save(); g.translate(22, -12); g.rotate(-0.7);                             // 湯匙
    ell(g, 0, 0, 5, 8, "#f6f1e7", INK, 1.6);
    g.fillStyle = "#f6f1e7"; roundRect(g, -2, 6, 4, 18, 2); g.fill(); g.stroke();
    g.restore();
  } else if (f.includes("水果冰")) {
    ell(g, 0, 22, 34, 8, "#dfe9ef", INK);                                       // 玻璃盤
    g.fillStyle = "#fbfdff"; g.strokeStyle = INK; g.lineWidth = 2.2;            // 刨冰山
    g.beginPath(); g.moveTo(-30, 20); g.quadraticCurveTo(-26, -24, 0, -30); g.quadraticCurveTo(26, -24, 30, 20); g.closePath(); g.fill(); g.stroke();
    const fruit = [["#f4a62a", -12, 2], ["#f4a62a", 8, -8], ["#e5534b", -2, -14], ["#7fb24a", 14, 6], ["#e5534b", -18, 12], ["#f4a62a", 4, 10], ["#7fb24a", -6, -2]];
    for (const [c, x, y] of fruit) { g.fillStyle = c; g.fillRect(x - 4.5, y - 4.5, 9, 9); g.strokeStyle = "rgba(90,62,46,0.6)"; g.lineWidth = 1; g.strokeRect(x - 4.5, y - 4.5, 9, 9); }
    g.strokeStyle = "rgba(255,248,225,0.95)"; g.lineWidth = 3;                  // 煉乳
    g.beginPath(); g.moveTo(-18, -14); g.quadraticCurveTo(0, -4, 18, -16); g.stroke();
  } else if (f.includes("煎餅")) {
    for (const [x, y, a] of [[-12, 8, -0.2], [10, 4, 0.25], [-2, -6, 0]]) {    // 三片煎餅
      g.save(); g.translate(x, y); g.rotate(a);
      ell(g, 0, 0, 22, 14, "#e8c88e", INK);
      ell(g, 0, 0, 17, 10, null, "#c79a55", 1.4);
      g.fillStyle = "#b88645"; g.font = "900 9px serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("福", 0, 0);
      g.restore();
    }
    g.fillStyle = "#a65a4b"; roundRect(g, -36, 20, 72, 12, 4); g.fill();         // 紙袋封條
    g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke();
  } else if (f.includes("冬瓜茶")) {
    g.fillStyle = "rgba(230,240,245,0.9)"; g.strokeStyle = INK; g.lineWidth = 2.2; // 杯子
    g.beginPath(); g.moveTo(-18, -26); g.lineTo(18, -26); g.lineTo(13, 30); g.lineTo(-13, 30); g.closePath(); g.fill();
    g.fillStyle = "#c78a3a";
    g.beginPath(); g.moveTo(-16.5, -14); g.lineTo(16.5, -14); g.lineTo(13, 30); g.lineTo(-13, 30); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-18, -26); g.lineTo(18, -26); g.lineTo(13, 30); g.lineTo(-13, 30); g.closePath(); g.stroke();
    g.fillStyle = "rgba(255,255,255,0.7)";
    for (const [x, y] of [[-6, -8], [5, -4], [-2, 4]]) { roundRect(g, x - 4, y - 4, 8, 8, 2); g.fill(); }
    g.strokeStyle = "#a65a4b"; g.lineWidth = 3.5; g.beginPath(); g.moveTo(6, -38); g.lineTo(2, 20); g.stroke(); // 吸管
    g.fillStyle = "#8a5a2b"; roundRect(g, 20, 14, 20, 14, 3); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.6; g.stroke(); // 冬瓜茶磚
  } else if (f.includes("豬心")) {
    const b = foodBowl(g, { band: "#6f8b74" });
    ell(g, b.cx, b.cy, b.rx, b.ry, "#e4c99a");
    g.strokeStyle = "rgba(255,255,255,0.8)"; g.lineWidth = 1.4;                  // 冬粉
    for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(b.cx + i * 6 - 6, b.cy - 6); g.quadraticCurveTo(b.cx + i * 6, b.cy + 4, b.cx + i * 6 + 6, b.cy - 2); g.stroke(); }
    for (const [x, y] of [[-12, 0], [4, -3], [16, 2]]) ell(g, b.cx + x, b.cy + y, 8, 4, "#b8605a", "#7c3a35", 1.4); // 豬心片
    dots(g, 10, b.cx, b.cy, b.rx * 0.8, b.ry * 0.7, "#e2c35a", 1.3, 12);
    steam(g, [-12, 4, 18], -12);
  } else {
    const b = foodBowl(g, {});
    ell(g, b.cx, b.cy, b.rx, b.ry, "#d9a066");
    steam(g, [-8, 8], -12);
  }
  g.restore();
}

/** 花磚（臺灣彩繪磁磚）：一塊 size×size 的花磚，variant 0/1 兩種花樣 */
export function drawMajolica(g, x, y, size, variant = 0) {
  const s = size;
  g.save();
  g.translate(x, y);
  g.fillStyle = "#f4ecd8";
  g.fillRect(0, 0, s, s);
  const c = s / 2;
  const teal = "#4f8f8b", pink = "#d77a7a", yellow = "#e7b84a", green = "#6f9a5b", blue = "#3f6c99";
  // 四角的四分之一花（拼起來成為完整的花）
  for (const [cx, cy] of [[0, 0], [s, 0], [0, s], [s, s]]) {
    g.fillStyle = variant ? blue : teal;
    g.beginPath(); g.arc(cx, cy, s * 0.22, 0, Math.PI * 2); g.fill();
    g.fillStyle = yellow;
    g.beginPath(); g.arc(cx, cy, s * 0.08, 0, Math.PI * 2); g.fill();
  }
  // 中央花朵：四片花瓣 + 葉子
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + (variant ? Math.PI / 4 : 0);
    g.fillStyle = green;
    g.beginPath(); g.ellipse(c + Math.cos(a + Math.PI / 4) * s * 0.2, c + Math.sin(a + Math.PI / 4) * s * 0.2, s * 0.09, s * 0.04, a + Math.PI / 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = variant ? pink : pink;
    g.beginPath(); g.ellipse(c + Math.cos(a) * s * 0.13, c + Math.sin(a) * s * 0.13, s * 0.12, s * 0.07, a, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = yellow;
  g.beginPath(); g.arc(c, c, s * 0.07, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(90,62,46,0.35)";
  g.lineWidth = Math.max(1, s * 0.03);
  g.strokeRect(0.5, 0.5, s - 1, s - 1);
  g.restore();
}

/** 單張花磚貼圖（棋盤邊框等用） */
export function majolicaTexture(variant = 0) {
  return cached("majolica" + variant, () => {
    const c = canvas(256);
    const g = c.getContext("2d");
    drawMajolica(g, 0, 0, 128, variant);
    drawMajolica(g, 128, 0, 128, 1 - variant);
    drawMajolica(g, 0, 128, 128, 1 - variant);
    drawMajolica(g, 128, 128, 128, variant);
    return toTexture(c, { repeat: [1, 1] });
  });
}

/** 紅磚人行道（籃紋鋪法） */
export function brickPaveTexture() {
  return cached("brickPave", () => {
    const c = canvas(512);
    const g = c.getContext("2d");
    const r = rng(77);
    g.fillStyle = "#ddd0bb";
    g.fillRect(0, 0, 512, 512);
    const u = 32;
    // 柔和的老紅磚色（降低彩度，避免搶走棋盤與店面的焦點）
    const reds = ["#b98a76", "#c29683", "#ae7f6b", "#bd8f7a", "#c79e8a", "#b3846f"];
    const brick = (x, y, w, h) => {
      g.fillStyle = shade(reds[Math.floor(r() * reds.length)], (r() - 0.5) * 0.12);
      roundRect(g, x + 2, y + 2, w - 4, h - 4, 3);
      g.fill();
    };
    for (let i = 0; i < 512 / (2 * u); i++) {
      for (let j = 0; j < 512 / (2 * u); j++) {
        const x = i * 2 * u, y = j * 2 * u;
        if ((i + j) % 2 === 0) { brick(x, y, 2 * u, u); brick(x, y + u, 2 * u, u); }
        else { brick(x, y, u, 2 * u); brick(x + u, y, u, 2 * u); }
      }
    }
    for (let k = 0; k < 6000; k++) {
      g.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
      g.fillRect(r() * 512, r() * 512, 2, 2);
    }
    return toTexture(c, { repeat: [8, 5.7] });
  });
}

// ---------- 古地圖用的小圖示（墨線風格） ----------
function mapLabel(g, text, x, y, size = 30, color = "#6b3a2a", vertical = false) {
  g.save();
  g.fillStyle = color;
  g.font = `900 ${size}px ${SERIF}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(244,234,212,0.95)";
  g.shadowBlur = 6;
  if (vertical) [...text].forEach((ch, i) => g.fillText(ch, x, y + i * size * 1.05));
  else g.fillText(text, x, y);
  g.restore();
}

function mapTemple(g, x, y, s, roof = "#7c5146", wall = "#b5574a", tiers = 1) {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.lineJoin = "round";
  const roofL = (yy, w, h) => {
    g.fillStyle = roof;
    g.beginPath();
    g.moveTo(-w / 2 - 10, yy - h * 0.6);
    g.quadraticCurveTo(0, yy + h * 0.15, w / 2 + 10, yy - h * 0.6);
    g.lineTo(w / 2 - 4, yy + h * 0.4);
    g.lineTo(-w / 2 + 4, yy + h * 0.4);
    g.closePath();
    g.fill();
    g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke();
  };
  if (tiers > 1) {
    g.fillStyle = wall; g.fillRect(-26, -40, 52, 22); g.strokeStyle = INK; g.lineWidth = 2.4; g.strokeRect(-26, -40, 52, 22);
    roofL(-42, 64, 20);
  }
  g.fillStyle = wall; g.fillRect(-40, -8, 80, 42); g.strokeStyle = INK; g.lineWidth = 2.4; g.strokeRect(-40, -8, 80, 42);
  g.fillStyle = "#5a2e25"; g.fillRect(-10, 10, 20, 24);
  for (const xx of [-30, 22]) { g.fillStyle = "#f2e3c1"; g.fillRect(xx, 4, 8, 12); }
  roofL(-10, 92, 24);
  g.restore();
}

function mapFort(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  g.strokeStyle = INK; g.lineWidth = 2.4;
  g.fillStyle = "#b5654f"; g.fillRect(-46, 0, 92, 34); g.strokeRect(-46, 0, 92, 34);
  for (let i = -46; i < 46; i += 18) { g.fillRect(i, -8, 10, 8); g.strokeRect(i, -8, 10, 8); }
  g.fillStyle = "#f3ecdf"; g.fillRect(-14, -42, 28, 42); g.strokeRect(-14, -42, 28, 42);
  g.fillStyle = "#b5574a"; g.beginPath(); g.moveTo(-20, -40); g.lineTo(0, -60); g.lineTo(20, -40); g.closePath(); g.fill(); g.stroke();
  g.restore();
}

function mapGate(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  g.strokeStyle = INK; g.lineWidth = 2.4;
  g.fillStyle = "#c9b48a"; g.fillRect(-40, -6, 80, 44); g.strokeRect(-40, -6, 80, 44);
  g.fillStyle = "#5a2e25"; g.beginPath(); g.moveTo(-14, 38); g.lineTo(-14, 14); g.arc(0, 14, 14, Math.PI, 0); g.lineTo(14, 38); g.closePath(); g.fill();
  mapTemple(g, 0, -14, 70, "#6f5a4a", "#b5574a");
  g.restore();
}

function mapLanterns(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  g.strokeStyle = INK; g.lineWidth = 2;
  g.beginPath(); g.moveTo(-48, -30); g.quadraticCurveTo(0, -10, 48, -30); g.stroke();
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5, xx = -48 + 96 * t, yy = -30 + Math.sin(t * Math.PI) * 14 + 12;
    g.fillStyle = "#c0503c"; g.beginPath(); g.ellipse(xx, yy, 8, 10, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = "#e9b949"; g.fillRect(xx - 4, yy - 12, 8, 3); g.fillRect(xx - 4, yy + 9, 8, 3);
  }
  g.fillStyle = "#e7d3bd"; g.fillRect(-44, 14, 36, 26); g.fillRect(8, 10, 36, 30);
  g.strokeRect(-44, 14, 36, 26); g.strokeRect(8, 10, 36, 30);
  g.restore();
}

function mapStall(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  g.strokeStyle = INK; g.lineWidth = 2.2;
  for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? "#f2e6cf" : "#a65a4b"; g.fillRect(-45 + i * 15, -20, 15, 16); }
  g.strokeRect(-45, -20, 90, 16);
  g.fillStyle = "#8a6345"; g.fillRect(-42, -4, 5, 40); g.fillRect(37, -4, 5, 40);
  g.fillStyle = "#d9c3a5"; g.fillRect(-40, 18, 80, 12); g.strokeRect(-40, 18, 80, 12);
  for (const [xx, c] of [[-22, "#e9b949"], [0, "#f3ead8"], [22, "#c98b74"]]) { g.fillStyle = c; g.beginPath(); g.arc(xx, 14, 7, 0, Math.PI * 2); g.fill(); g.stroke(); }
  g.restore();
}

function mapBoat(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
  g.strokeStyle = INK; g.lineWidth = 2.2;
  g.fillStyle = "#8a5a3c";
  g.beginPath(); g.moveTo(-40, 10); g.lineTo(40, 10); g.lineTo(28, 26); g.lineTo(-30, 26); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#c0503c";
  g.beginPath(); g.moveTo(-6, 8); g.lineTo(-6, -40); g.lineTo(24, 4); g.closePath(); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(-10, 8); g.lineTo(-10, -26); g.lineTo(-32, 4); g.closePath(); g.fill(); g.stroke();
  g.restore();
}

function mapCompass(g, x, y, r) {
  g.save(); g.translate(x, y);
  g.strokeStyle = INK; g.lineWidth = 2;
  g.fillStyle = "rgba(244,234,212,0.9)"; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); g.stroke();
  g.beginPath(); g.arc(0, 0, r * 0.78, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2, long = i % 2 === 0;
    const L = long ? r * 0.92 : r * 0.55, w = long ? r * 0.16 : r * 0.1;
    g.fillStyle = i === 0 ? "#a65a4b" : (long ? "#5a3e2e" : "#c9a24b");
    g.beginPath();
    g.moveTo(Math.cos(a) * L, Math.sin(a) * L);
    g.lineTo(Math.cos(a + Math.PI / 2) * w, Math.sin(a + Math.PI / 2) * w);
    g.lineTo(Math.cos(a - Math.PI / 2) * w, Math.sin(a - Math.PI / 2) * w);
    g.closePath(); g.fill();
  }
  g.fillStyle = "#6b3a2a"; g.font = `900 ${Math.round(r * 0.36)}px ${SERIF}`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("北", 0, -r * 1.22);
  g.restore();
}

function mapSeal(g, x, y, s, text = "府城") {
  g.save(); g.translate(x, y); g.rotate(-0.08);
  g.fillStyle = "rgba(170,48,40,0.88)";
  roundRect(g, -s / 2, -s / 2, s, s, s * 0.08); g.fill();
  g.strokeStyle = "rgba(255,240,225,0.85)"; g.lineWidth = s * 0.05;
  roundRect(g, -s * 0.4, -s * 0.4, s * 0.8, s * 0.8, s * 0.05); g.stroke();
  g.fillStyle = "rgba(255,240,225,0.95)"; g.font = `900 ${Math.round(s * 0.34)}px ${SERIF}`; g.textAlign = "center"; g.textBaseline = "middle";
  [...text].forEach((ch, i) => g.fillText(ch, 0, -s * 0.18 + i * s * 0.36));
  g.restore();
}

/**
 * 府城美食古地圖：鋪在棋盤中央（被展示台、卡槽、標題蓋住的部分刻意留空）。
 * 尺寸對應棋盤內圈 7.06 × 3.06 單位（2048 × 888 像素，約 290 像素 / 單位）。
 */
export function foodMapTexture() {
  return cached("foodMap", () => {
    const W = 2048, H = 888;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const r = rng(1683);
    // 古紙底色、斑點與暈染
    g.fillStyle = "#efe2c4";
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) {
      const x = r() * W, y = r() * H, rr = 60 + r() * 220;
      const grd = g.createRadialGradient(x, y, 0, x, y, rr);
      grd.addColorStop(0, `rgba(196,160,110,${0.05 + r() * 0.07})`);
      grd.addColorStop(1, "rgba(196,160,110,0)");
      g.fillStyle = grd; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = r() > 0.5 ? "rgba(120,90,60,0.05)" : "rgba(255,255,255,0.06)";
      g.fillRect(r() * W, r() * H, 2, 2);
    }
    // 經緯格線
    g.strokeStyle = "rgba(120,90,60,0.10)"; g.lineWidth = 1.5;
    for (let x = 120; x < W; x += 160) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 100; y < H; y += 160) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }

    // 台江內海（左側）與海岸線
    const coast = [[330, 46], [300, 160], [350, 300], [290, 430], [330, 560], [280, 700], [320, 842]];
    g.beginPath(); g.moveTo(46, 46);
    coast.forEach(([x, y], i) => { if (i === 0) g.lineTo(x, y); else { const [px, py] = coast[i - 1]; g.quadraticCurveTo(px + 40, (py + y) / 2, x, y); } });
    g.lineTo(46, 842); g.closePath();
    const sea = g.createLinearGradient(46, 0, 340, 0);
    sea.addColorStop(0, "#9fc2c4"); sea.addColorStop(1, "#c5d9d2");
    g.fillStyle = sea; g.fill();
    g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
    g.strokeStyle = "rgba(60,100,110,0.45)"; g.lineWidth = 2.2;
    for (let i = 0; i < 26; i++) {
      const x = 70 + r() * 190, y = 70 + r() * 740;
      g.beginPath(); g.arc(x, y, 9, Math.PI * 1.1, Math.PI * 1.9); g.arc(x + 16, y, 9, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    }
    mapBoat(g, 150, 210, 70);
    mapBoat(g, 120, 640, 55);
    mapLabel(g, "台江內海", 110, 320, 34, "#2f5d6a", true);

    // 府城運河（後方）
    g.strokeStyle = "#a9c8c6"; g.lineWidth = 22; g.lineCap = "round";
    g.beginPath(); g.moveTo(300, 236); g.bezierCurveTo(380, 210, 420, 250, 470, 232); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 2; g.stroke();
    mapLabel(g, "運河", 400, 268, 24, "#2f5d6a");

    // 府城城牆（磚紅虛線）與城門
    g.save();
    g.strokeStyle = "#a65a4b"; g.lineWidth = 7; g.setLineDash([22, 12]);
    g.beginPath(); g.moveTo(600, 86); g.lineTo(1900, 86); g.quadraticCurveTo(1960, 86, 1960, 150); g.lineTo(1960, 800); g.quadraticCurveTo(1960, 842, 1900, 842); g.lineTo(1420, 842); g.stroke();
    g.restore();
    mapGate(g, 1935, 470, 70);
    mapLabel(g, "大東門", 1935, 540, 24);

    // 美食散步路線（紅色虛線）
    g.save();
    g.strokeStyle = "rgba(170,60,45,0.75)"; g.lineWidth = 5; g.setLineDash([14, 10]); g.lineCap = "round";
    g.beginPath();
    g.moveTo(470, 205);
    for (const [x, y] of [[620, 170], [780, 205], [940, 170], [1100, 205], [1260, 170], [1420, 205], [1580, 170], [1740, 205], [1860, 300], [1880, 640], [1760, 690], [1580, 790], [1420, 800]]) g.lineTo(x, y);
    g.moveTo(640, 810);
    g.lineTo(500, 760); g.lineTo(380, 800);
    g.stroke();
    g.restore();

    // 後方一排：地標與小吃交錯（V5.1：放大，從遠處的 3D 鏡頭也看得清楚）
    mapLanterns(g, 540, 148, 96); mapLabel(g, "神農街", 540, 236, 30);
    drawFood(g, "溫體牛肉湯", 690, 140, 92);
    mapTemple(g, 850, 138, 98, "#6f5a4a", "#b5574a", 2); mapLabel(g, "赤崁樓", 850, 236, 30);
    drawFood(g, "擔仔麵", 1010, 140, 90);
    mapTemple(g, 1170, 146, 100, "#7c5146", "#c0503c"); mapLabel(g, "大天后宮", 1170, 236, 30);
    drawFood(g, "碗粿", 1330, 145, 88);
    mapTemple(g, 1490, 146, 96, "#5f6b66", "#b5574a"); mapLabel(g, "孔子廟", 1490, 236, 30);
    drawFood(g, "虱目魚鹹粥", 1650, 140, 90);
    drawFood(g, "豆花", 1800, 150, 80);
    // 前方
    mapStall(g, 560, 716, 96); mapLabel(g, "國華街", 560, 806, 30);
    drawFood(g, "蝦捲", 1470, 720, 92);
    drawFood(g, "冬瓜茶", 1600, 712, 74);
    mapFort(g, 230, 750, 84); mapLabel(g, "安平古堡", 230, 818, 28);
    drawFood(g, "豬心冬粉", 1880, 760, 74);
    mapCompass(g, 1740, 772, 50);
    mapSeal(g, 1905, 170, 84);
    // 左右空檔的小吃
    drawFood(g, "水果冰", 500, 470, 80);
    drawFood(g, "煎餅", 1545, 470, 80);

    // 花磚邊框
    const tile = 46;
    for (let x = 0; x < W; x += tile) { drawMajolica(g, x, 0, tile, (x / tile) % 2); drawMajolica(g, x, H - tile, tile, (x / tile + 1) % 2); }
    for (let y = tile; y < H - tile; y += tile) { drawMajolica(g, 0, y, tile, (y / tile) % 2); drawMajolica(g, W - tile, y, tile, (y / tile + 1) % 2); }
    g.strokeStyle = "#8a6345"; g.lineWidth = 4;
    g.strokeRect(tile + 2, tile + 2, W - tile * 2 - 4, H - tile * 2 - 4);
    return toTexture(c);
  });
}
