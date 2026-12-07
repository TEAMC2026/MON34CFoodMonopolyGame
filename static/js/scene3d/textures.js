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
  // 圖示
  drawIcon(g, type, 128, 92, 54, shade(col, -0.1));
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
