// 程序化道具：骰子、銅錢、地契、卡牌、美食模型、燈籠、植栽、攤販桌椅……
// 尺寸以「1 個遊戲格 = 1 單位」為基準
import * as THREE from "three";
import { mat, metal, rbox, geo, mesh } from "./materials.js";
import * as T from "./textures.js";
import { bakeLocal } from "./batching.js";

const V2 = THREE.Vector2;

// ------------------------------------------------------------------ 骰子
export function makeDice(size = 0.26) {
  // BoxGeometry 面順序：+x, -x, +y, -y, +z, -z；對面點數和為 7
  const order = [3, 4, 1, 6, 2, 5];
  const mats = order.map((n) => new THREE.MeshStandardMaterial({ map: T.diceFaceTexture(n), roughness: 0.6 }));
  const m = mesh(rbox(size, size, size, size * 0.18, 4), mats, { name: "dice" });
  m.userData.faceOrder = order;
  return m;
}

// ------------------------------------------------------------------ 銅錢
function coinGeometry() {
  return geo("coin", () => {
    const R = 0.12, h = 0.035;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, R, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.moveTo(-h, -h); hole.lineTo(-h, h); hole.lineTo(h, h); hole.lineTo(h, -h); hole.lineTo(-h, -h);
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.018, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 40 });
    // 讓貼圖對齊錢幣正面：UV 由形狀座標換算到 0~1
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (2 * R) + 0.5, uv.getY(i) / (2 * R) + 0.5);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0.006, 0);
    return g;
  });
}

let coinMat = null;
export function coinMaterial() {
  if (!coinMat) {
    coinMat = new THREE.MeshStandardMaterial({
      color: "#c79a45", metalness: 0.9, roughness: 0.38,
      bumpMap: T.coinFaceTexture(), bumpScale: 2.2, roughnessMap: T.coinFaceTexture(),
    });
  }
  return coinMat;
}
let coinDarkMat = null;
function coinDarkMaterial() {
  if (!coinDarkMat) {
    coinDarkMat = coinMaterial().clone();
    coinDarkMat.color.set("#9a6a3a");
  }
  return coinDarkMat;
}

export function makeCoin(dark = false) {
  return mesh(coinGeometry(), dark ? coinDarkMaterial() : coinMaterial(), { name: "coin" });
}

export function makeCoinStack(n = 5, seed = 1) {
  const g = new THREE.Group();
  const r = T.rng(seed);
  for (let i = 0; i < n; i++) {
    const c = makeCoin(i % 3 === 1);
    c.position.set((r() - 0.5) * 0.02, i * 0.031, (r() - 0.5) * 0.02);
    c.rotation.y = r() * Math.PI;
    g.add(c);
  }
  return g;
}

// ------------------------------------------------------------------ 地契
export function makeDeedScroll() {
  const g = new THREE.Group();
  g.name = "deed";
  const paper = mesh(geo("deedPaper", () => new THREE.PlaneGeometry(0.34, 0.42)),
    new THREE.MeshStandardMaterial({ map: T.deedTexture(), roughness: 0.95, side: THREE.DoubleSide }), { cast: false });
  paper.rotation.x = -Math.PI / 2;
  paper.position.y = 0.012;
  g.add(paper);
  const rollerGeo = geo("roller", () => new THREE.CylinderGeometry(0.022, 0.022, 0.4, 16).rotateZ(Math.PI / 2));
  const capGeo = geo("rollerCap", () => new THREE.CylinderGeometry(0.03, 0.03, 0.03, 16).rotateZ(Math.PI / 2));
  const wood = mat(T.PAL.woodDark, { roughness: 0.6, map: T.woodTexture(T.PAL.woodDark) });
  const paperRoll = mat("#e8d6b0", { roughness: 0.95 });
  for (const z of [-0.22, 0.22]) {
    const roll = mesh(geo("paperRoll", () => new THREE.CylinderGeometry(0.03, 0.03, 0.34, 16).rotateZ(Math.PI / 2)), paperRoll);
    roll.position.set(0, 0.03, z);
    g.add(roll);
    const rod = mesh(rollerGeo, wood);
    rod.position.set(0, 0.03, z);
    g.add(rod);
    for (const x of [-0.2, 0.2]) {
      const cap = mesh(capGeo, metal("#b8893e", 0.4));
      cap.position.set(x, 0.03, z);
      g.add(cap);
    }
  }
  return g;
}

export function makeSealStamp() {
  const g = new THREE.Group();
  const red = mat("#9e3b30", { roughness: 0.5 });
  const base = mesh(rbox(0.09, 0.07, 0.09, 0.012), red);
  base.position.y = 0.035;
  const knob = mesh(geo("sealKnob", () => new THREE.SphereGeometry(0.045, 20, 14)), mat("#7f4136", { roughness: 0.4 }));
  knob.position.y = 0.11;
  knob.scale.set(1, 1.2, 1);
  const neck = mesh(geo("sealNeck", () => new THREE.CylinderGeometry(0.025, 0.035, 0.05, 16)), red);
  neck.position.y = 0.08;
  g.add(base, neck, knob);
  return g;
}

// ------------------------------------------------------------------ 卡牌
export function makeCard(kind) {
  const geom = rbox(0.3, 0.012, 0.42, 0.006, 1);
  const face = new THREE.MeshStandardMaterial({ map: T.cardFaceTexture(kind), roughness: 0.9 });
  const back = new THREE.MeshStandardMaterial({ map: T.cardBackTexture(kind), roughness: 0.9 });
  const edge = mat("#efe6d3", { roughness: 0.95 });
  // 面順序：+x, -x, +y(正面), -y(背面), +z, -z
  const m = mesh(geom, [edge, edge, face, back, edge, edge], { name: "card" });
  return m;
}

/** 卡槽 + 牌堆（最上面一張朝上，顯示卡牌種類） */
export function makeDeck(kind, n = 7) {
  const g = new THREE.Group();
  g.name = kind + "Deck";
  const tray = mesh(rbox(0.42, 0.05, 0.54, 0.015), mat(T.PAL.wood, { map: T.woodTexture(), roughness: 0.7 }));
  tray.position.y = 0.025;
  g.add(tray);
  const r = T.rng(kind === "task" ? 4 : 9);
  for (let i = 0; i < n; i++) {
    const c = makeCard(kind);
    c.position.set((r() - 0.5) * 0.012, 0.056 + i * 0.013, (r() - 0.5) * 0.012);
    c.rotation.y = (r() - 0.5) * 0.06;
    g.add(c);
  }
  return g;
}

// ------------------------------------------------------------------ 美食模型（黏土 / 陶瓷質感）
function lathe(key, pts, seg = 28) {
  return geo(key, () => new THREE.LatheGeometry(pts.map(([x, y]) => new V2(x, y)), seg));
}

function bowl(color = "#efe8da", rim = "#5a7d8c", r = 0.11, h = 0.075) {
  const g = new THREE.Group();
  const geom = lathe(`bowl${r}${h}`, [[0, 0], [r * 0.45, 0], [r * 0.48, h * 0.12], [r * 0.6, h * 0.16], [r * 0.85, h * 0.45], [r, h], [r * 0.94, h], [r * 0.8, h * 0.55], [r * 0.5, h * 0.25], [0, h * 0.22]]);
  const m = mesh(geom, mat(color, { roughness: 0.35, side: THREE.DoubleSide }));
  g.add(m);
  const band = mesh(geo(`bowlband${r}${h}`, () => new THREE.TorusGeometry(r * 0.975, 0.006, 6, 32).rotateX(Math.PI / 2)), mat(rim, { roughness: 0.4 }));
  band.position.y = h * 0.93;
  g.add(band);
  g.userData.inner = { y: h * 0.82, r: r * 0.9 };
  return g;
}

function soupSurface(r, color, opacity = 1) {
  return mesh(geo(`soup${r}`, () => new THREE.CircleGeometry(r, 28).rotateX(-Math.PI / 2)),
    mat(color, { roughness: 0.15, transparent: opacity < 1, opacity }), { cast: false });
}

export function makeXiaolongbao() {
  // 竹蒸籠 + 小籠包
  const g = new THREE.Group();
  g.name = "food-xiaolongbao";
  const bamboo = mat("#c7a373", { roughness: 0.8, map: T.woodTexture("#c7a373", "bamboo"), side: THREE.DoubleSide });
  const ring = mesh(geo("steamer", () => new THREE.CylinderGeometry(0.16, 0.16, 0.08, 32, 1, true)), bamboo);
  ring.position.y = 0.04;
  const floor = mesh(geo("steamerFloor", () => new THREE.CylinderGeometry(0.155, 0.155, 0.012, 32)), mat("#b48d5c", { roughness: 0.9 }));
  floor.position.y = 0.012;
  const rim = mesh(geo("steamerRim", () => new THREE.TorusGeometry(0.16, 0.012, 8, 40).rotateX(Math.PI / 2)), mat("#a8834f"));
  rim.position.y = 0.08;
  g.add(ring, floor, rim);
  const dumpGeo = lathe("dumpling", [[0, 0], [0.045, 0], [0.055, 0.015], [0.05, 0.035], [0.032, 0.052], [0.012, 0.064], [0.004, 0.072], [0, 0.072]], 18);
  const dough = mat("#f4ecdc", { roughness: 0.55 });
  const pos = [[0, 0], [0.08, 0.04], [-0.08, 0.04], [0.04, -0.08], [-0.05, -0.075]];
  for (const [x, z] of pos) {
    const d = mesh(dumpGeo, dough);
    d.position.set(x, 0.018, z);
    d.rotation.y = x * 20;
    g.add(d);
  }
  return g;
}

export function makeWanguo() {
  // 碗粿：小瓷碗 + 米漿糕 + 蛋黃、肉燥
  const g = bowl("#f1ece2", "#4d6f86", 0.09, 0.06);
  const top = soupSurface(0.078, "#a9825c");
  top.position.y = 0.055;
  g.add(top);
  const yolk = mesh(geo("yolk", () => new THREE.SphereGeometry(0.022, 14, 10)), mat("#d9a441", { roughness: 0.6 }));
  yolk.position.set(0.015, 0.058, 0.01);
  yolk.scale.y = 0.55;
  const meat = mesh(rbox(0.04, 0.012, 0.03, 0.005), mat("#7a4a32", { roughness: 0.7 }));
  meat.position.set(-0.025, 0.06, -0.015);
  const sauce = mesh(geo("sauce", () => new THREE.CircleGeometry(0.03, 16).rotateX(-Math.PI / 2)), mat("#5b3424", { roughness: 0.2 }), { cast: false });
  sauce.position.set(-0.01, 0.057, 0.025);
  g.add(yolk, meat, sauce);
  g.name = "food-wanguo";
  return g;
}

export function makeShrimpRoll() {
  // 蝦捲：盤子 + 金黃蝦捲 + 高麗菜絲
  const g = new THREE.Group();
  g.name = "food-shrimproll";
  const plate = mesh(lathe("plate", [[0, 0], [0.13, 0], [0.16, 0.018], [0.155, 0.02], [0.12, 0.008], [0, 0.008]], 32), mat("#f1ece2", { roughness: 0.3 }));
  g.add(plate);
  const rollGeo = geo("roll", () => new THREE.CapsuleGeometry(0.022, 0.1, 6, 12).rotateZ(Math.PI / 2));
  const fried = mat("#c98a3e", { roughness: 0.75, bumpMap: T.noiseTexture("crispy", 2, 90), bumpScale: 3 });
  for (let i = 0; i < 3; i++) {
    const r = mesh(rollGeo, fried);
    r.position.set(-0.02 + i * 0.012, 0.032, -0.05 + i * 0.048);
    r.rotation.y = 0.25 - i * 0.08;
    g.add(r);
  }
  const cabbage = mat("#b9c994", { roughness: 0.8 });
  for (let i = 0; i < 6; i++) {
    const s = mesh(rbox(0.05, 0.008, 0.012, 0.004), cabbage);
    s.position.set(0.09, 0.016 + i * 0.004, -0.04 + i * 0.016);
    s.rotation.y = i;
    g.add(s);
  }
  return g;
}

export function makeBeefSoup() {
  // 牛肉湯：清湯 + 粉紅牛肉片 + 薑絲
  const g = bowl("#efe8da", "#7f4136", 0.12, 0.08);
  g.name = "food-beefsoup";
  const broth = soupSurface(0.105, "#c79a5c", 0.92);
  broth.position.y = 0.066;
  g.add(broth);
  const beef = mat("#d18a83", { roughness: 0.6 });
  for (let i = 0; i < 4; i++) {
    const s = mesh(rbox(0.06, 0.006, 0.04, 0.004), beef);
    const a = (i / 4) * Math.PI * 2;
    s.position.set(Math.cos(a) * 0.04, 0.069 + i * 0.002, Math.sin(a) * 0.04);
    s.rotation.set(0.1, a, 0.08);
    g.add(s);
  }
  const ginger = mat("#e8cf8a");
  for (let i = 0; i < 5; i++) {
    const s = mesh(rbox(0.035, 0.004, 0.004, 0.0015, 1), ginger);
    s.position.set(-0.01 + i * 0.006, 0.075, 0.005 - i * 0.004);
    s.rotation.y = i * 0.7;
    g.add(s);
  }
  return g;
}

function noodleBowl(soup = "#c7955a", noodle = "#e6cf8f", top = "#7a4a32") {
  const g = bowl("#efe8da", "#5a7d8c", 0.11, 0.075);
  const s = soupSurface(0.095, soup, 0.95);
  s.position.y = 0.062;
  g.add(s);
  const n = mat(noodle, { roughness: 0.6 });
  for (let i = 0; i < 5; i++) {
    const t = mesh(geo("noodle", () => new THREE.TorusGeometry(0.03, 0.006, 6, 16, Math.PI * 1.4).rotateX(Math.PI / 2)), n);
    t.position.set((i - 2) * 0.012, 0.064, (i % 2) * 0.02 - 0.01);
    t.rotation.y = i * 1.3;
    g.add(t);
  }
  const m = mesh(geo("meatball", () => new THREE.SphereGeometry(0.02, 12, 8)), mat(top, { roughness: 0.7 }));
  m.position.set(0.02, 0.068, -0.02);
  m.scale.y = 0.5;
  g.add(m);
  const shrimp = mesh(geo("shrimp", () => new THREE.TorusGeometry(0.018, 0.008, 6, 12, Math.PI * 1.3)), mat("#e08a64"));
  shrimp.position.set(-0.03, 0.07, 0.02);
  shrimp.rotation.x = -Math.PI / 2;
  g.add(shrimp);
  return g;
}

function creamBowl(fill, bits = []) {
  const g = bowl("#f4efe6", "#8a9e8c", 0.1, 0.065);
  const s = soupSurface(0.085, fill);
  s.position.y = 0.055;
  g.add(s);
  bits.forEach(([color, x, z, size], i) => {
    const b = mesh(rbox(size, size, size, size * 0.3), mat(color, { roughness: 0.5 }));
    b.position.set(x, 0.062, z);
    b.rotation.y = i;
    g.add(b);
  });
  return g;
}

function pancakeStack() {
  const g = new THREE.Group();
  const p = mat("#d8ac67", { roughness: 0.7, bumpMap: T.noiseTexture("crispy", 2, 90), bumpScale: 2 });
  const pg = geo("pancake", () => new THREE.CylinderGeometry(0.075, 0.075, 0.012, 24));
  for (let i = 0; i < 5; i++) {
    const m = mesh(pg, p);
    m.position.set((i % 2) * 0.008, 0.006 + i * 0.013, 0);
    g.add(m);
  }
  const plate = mesh(lathe("plateS", [[0, 0], [0.09, 0], [0.11, 0.012], [0, 0.005]], 24), mat("#f1ece2", { roughness: 0.3 }));
  g.add(plate);
  return g;
}

function teaCup() {
  const g = new THREE.Group();
  const cup = mesh(lathe("cup", [[0, 0], [0.045, 0], [0.055, 0.14], [0.05, 0.14], [0.04, 0.01], [0, 0.01]], 20), mat("#f6f1e8", { roughness: 0.4, transparent: true, opacity: 0.85 }));
  const tea = mesh(geo("tea", () => new THREE.CylinderGeometry(0.048, 0.042, 0.11, 20)), mat("#8a5a32", { roughness: 0.2 }));
  tea.position.y = 0.065;
  const lid = mesh(geo("teaLid", () => new THREE.CylinderGeometry(0.056, 0.056, 0.01, 20)), mat("#c94f3f"));
  lid.position.y = 0.145;
  const straw = mesh(geo("straw", () => new THREE.CylinderGeometry(0.006, 0.006, 0.1, 8)), mat("#e9dfcf"));
  straw.position.set(0.01, 0.19, 0);
  straw.rotation.z = 0.15;
  g.add(tea, cup, lid, straw);
  return g;
}

/** 依店家特色美食建立模型 */
export function makeFoodModel(kind) {
  switch (kind) {
    case "溫體牛肉湯": return makeBeefSoup();
    case "蝦捲": return makeShrimpRoll();
    case "碗粿": return makeWanguo();
    case "小籠包": return makeXiaolongbao();
    case "擔仔麵": return noodleBowl();
    case "豬心冬粉": return noodleBowl("#c9a77a", "#efe6d0", "#9a5a48");
    case "虱目魚鹹粥": return creamBowl("#efe4cc", [["#f2efe6", 0.02, 0.01, 0.03], ["#9bb07f", -0.03, -0.02, 0.012], ["#d7b06a", 0.0, -0.03, 0.02]]);
    case "豆花": return creamBowl("#efdcb2", [["#c58f4c", 0.03, 0.01, 0.018], ["#c58f4c", -0.02, 0.03, 0.018], ["#9a6e44", -0.01, -0.03, 0.022]]);
    case "水果冰": return creamBowl("#f1ece4", [["#d9726a", 0.03, 0.0, 0.03], ["#e6b85a", -0.03, 0.02, 0.03], ["#a9c47e", 0.0, -0.035, 0.028], ["#f2e9d2", -0.01, 0.0, 0.035]]);
    case "煎餅": return pancakeStack();
    case "冬瓜茶": return teaCup();
    default: return creamBowl("#e6d3b0");
  }
}

// ------------------------------------------------------------------ 燈籠、植栽、街道小物
export function makeLantern(scale = 1, color = "#b8473a") {
  const g = new THREE.Group();
  g.name = "lantern";
  const body = mesh(geo("lanternBody", () => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      pts.push(new V2(0.02 + Math.sin(t * Math.PI) * 0.075, t * 0.2));
    }
    return new THREE.LatheGeometry(pts, 20);
  }), mat(color, { roughness: 0.6, emissive: "#ff9a55", emissiveIntensity: 0.25 }));
  body.material.userData.lantern = true;
  body.position.y = -0.2;
  const capGeo = geo("lanternCap", () => new THREE.CylinderGeometry(0.03, 0.03, 0.025, 14));
  const gold = mat("#2f2722", { roughness: 0.6 });
  const top = mesh(capGeo, gold); top.position.y = 0.0;
  const bot = mesh(capGeo, gold); bot.position.y = -0.2;
  const tassel = mesh(geo("tassel", () => new THREE.ConeGeometry(0.015, 0.07, 8)), gold);
  tassel.position.y = -0.25;
  tassel.rotation.x = Math.PI;
  const string = mesh(geo("lanternString", () => new THREE.CylinderGeometry(0.003, 0.003, 0.08, 4)), gold, { cast: false });
  string.position.y = 0.05;
  g.add(body, top, bot, tassel, string);
  bakeLocal(g);
  g.scale.setScalar(scale);
  return g;
}

export function makeTree(seed = 1, scale = 1) {
  const g = new THREE.Group();
  g.name = "tree";
  const r = T.rng(seed);
  const trunk = mesh(geo("trunk", () => new THREE.CylinderGeometry(0.05, 0.08, 0.7, 10)), mat("#6b5040", { roughness: 0.95 }));
  trunk.position.y = 0.35;
  g.add(trunk);
  const leafColors = ["#7f9a7c", "#6f8b6c", "#8fa786"];
  const leafGeo = geo("leaf", () => new THREE.IcosahedronGeometry(0.28, 1));
  const foliage = new THREE.Group();
  foliage.name = "foliage";
  for (let i = 0; i < 6; i++) {
    const l = mesh(leafGeo, mat(leafColors[i % 3], { roughness: 0.9, flat: true }));
    l.position.set((r() - 0.5) * 0.45, 0.75 + r() * 0.35, (r() - 0.5) * 0.45);
    l.scale.setScalar(0.7 + r() * 0.5);
    foliage.add(l);
  }
  g.add(foliage);
  bakeLocal(foliage);
  // 樹池
  const pit = mesh(rbox(0.36, 0.06, 0.36, 0.02), mat("#9c968c", { map: T.stoneTexture() }));
  pit.position.y = 0.03;
  g.add(pit);
  g.scale.setScalar(scale);
  return g;
}

export function makePottedPlant(seed = 1, scale = 1) {
  const g = new THREE.Group();
  g.name = "plant";
  const r = T.rng(seed);
  const pot = mesh(lathe("pot", [[0, 0], [0.07, 0], [0.09, 0.12], [0.095, 0.13], [0, 0.13]], 18), mat(r() > 0.5 ? "#a8634f" : "#8a9e8c", { roughness: 0.7 }));
  g.add(pot);
  const leaf = mat(r() > 0.5 ? "#6f8b6c" : "#829c7c", { roughness: 0.9, flat: true });
  for (let i = 0; i < 5; i++) {
    const l = mesh(geo("pleaf", () => new THREE.IcosahedronGeometry(0.07, 0)), leaf);
    l.position.set((r() - 0.5) * 0.1, 0.17 + r() * 0.08, (r() - 0.5) * 0.1);
    l.scale.set(1, 1.3, 1);
    g.add(l);
  }
  g.scale.setScalar(scale);
  return g;
}

export function makeStallSet(seed = 1) {
  // 攤販桌椅：小方桌 + 兩張圓凳 + 一碗小吃
  const g = new THREE.Group();
  g.name = "stall";
  const r = T.rng(seed);
  const red = mat("#a65a4b", { roughness: 0.6 });
  const top = mesh(rbox(0.36, 0.03, 0.36, 0.01), mat("#d9c9ad", { roughness: 0.6 }));
  top.position.y = 0.26;
  g.add(top);
  const legGeo = geo("tableLeg", () => new THREE.CylinderGeometry(0.012, 0.012, 0.25, 6));
  for (const [x, z] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) {
    const l = mesh(legGeo, red);
    l.position.set(x, 0.125, z);
    g.add(l);
  }
  const stoolGeo = geo("stool", () => new THREE.CylinderGeometry(0.07, 0.06, 0.16, 14));
  for (const [x, z] of [[-0.3, 0.05], [0.3, -0.05]]) {
    const s = mesh(stoolGeo, red);
    s.position.set(x, 0.08, z);
    g.add(s);
  }
  const foods = ["擔仔麵", "碗粿", "豆花"];
  const f = makeFoodModel(foods[Math.floor(r() * foods.length)]);
  f.scale.setScalar(0.8);
  f.position.y = 0.275;
  g.add(f);
  return g;
}

export function makeMenuBoard(text = "今日菜單") {
  // 木製菜單立牌
  const g = new THREE.Group();
  g.name = "menu";
  const wood = mat(T.PAL.wood, { map: T.woodTexture(), roughness: 0.7 });
  const board = mesh(rbox(0.3, 0.4, 0.03, 0.01), wood);
  board.position.y = 0.32;
  board.rotation.x = -0.12;
  const face = mesh(geo("menuFace", () => new THREE.PlaneGeometry(0.25, 0.34)),
    new THREE.MeshStandardMaterial({ map: T.signTexture(text, { w: 128, h: 192, bg: "#3d4a40", fg: "#efe6d6", border: "#8a6345", vertical: true }), roughness: 0.9 }), { cast: false });
  face.position.set(0, 0.32, 0.017);
  face.rotation.x = -0.12;
  const legGeo = geo("menuLeg", () => new THREE.CylinderGeometry(0.01, 0.01, 0.3, 6));
  for (const x of [-0.12, 0.12]) {
    const l = mesh(legGeo, wood);
    l.position.set(x, 0.12, -0.03);
    l.rotation.x = 0.2;
    g.add(l);
  }
  g.add(board, face);
  return g;
}

export function makeNoticeBoard(text = "美食任務") {
  // 任務告示欄（任務格旁）
  const g = new THREE.Group();
  g.name = "notice";
  const wood = mat(T.PAL.woodDark, { map: T.woodTexture(T.PAL.woodDark), roughness: 0.7 });
  for (const x of [-0.22, 0.22]) {
    const p = mesh(rbox(0.04, 0.5, 0.04, 0.01), wood);
    p.position.set(x, 0.25, 0);
    g.add(p);
  }
  const board = mesh(rbox(0.5, 0.28, 0.03, 0.01), wood);
  board.position.y = 0.36;
  g.add(board);
  const face = mesh(geo("noticeFace", () => new THREE.PlaneGeometry(0.44, 0.22)),
    new THREE.MeshStandardMaterial({ map: T.signTexture(text, { w: 256, h: 128, bg: "#efe2c4", fg: "#4d6b52", border: "#6f8b74" }), roughness: 0.9 }), { cast: false });
  face.position.set(0, 0.36, 0.017);
  g.add(face);
  const roof = mesh(rbox(0.6, 0.03, 0.12, 0.01), mat("#7f4136"));
  roof.position.set(0, 0.52, 0.02);
  g.add(roof);
  return g;
}

export function makeStreetLamp() {
  const g = new THREE.Group();
  g.name = "lamp";
  const dark = mat("#3f3a35", { roughness: 0.5, metalness: 0.3 });
  const pole = mesh(geo("lampPole", () => new THREE.CylinderGeometry(0.018, 0.026, 1.2, 8)), dark);
  pole.position.y = 0.6;
  const head = mesh(geo("lampHead", () => new THREE.CylinderGeometry(0.05, 0.08, 0.12, 6)), dark);
  head.position.y = 1.26;
  const glass = mesh(geo("lampGlass", () => new THREE.CylinderGeometry(0.06, 0.05, 0.1, 6)), mat("#f6e2b0", { emissive: "#f2c27a", emissiveIntensity: 0.6 }));
  glass.material.userData.lamp = true;
  glass.position.y = 1.16;
  g.add(pole, head, glass);
  return g;
}

/** 掛在兩點之間的一串燈籠 */
export function makeLanternString(a, b, count = 7, sag = 0.25) {
  const g = new THREE.Group();
  g.name = "lanternString";
  const pts = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    pts.push(p);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const wire = mesh(new THREE.TubeGeometry(curve, 30, 0.006, 4), mat("#3b2e25"), { cast: false });
  g.add(wire);
  for (let i = 1; i < count; i++) {
    const p = curve.getPoint(i / count);
    const l = makeLantern(0.7, i % 2 ? "#b8473a" : "#c9894a");
    l.position.copy(p);
    g.add(l);
  }
  return g;
}

/** 蒸氣攤：推車 + 大鍋 */
export function makeCart(seed = 2) {
  const g = new THREE.Group();
  g.name = "cart";
  const wood = mat(T.PAL.wood, { map: T.woodTexture(), roughness: 0.7 });
  const body = mesh(rbox(0.56, 0.3, 0.32, 0.02), wood);
  body.position.y = 0.25;
  g.add(body);
  const wheelGeo = geo("wheel", () => new THREE.TorusGeometry(0.08, 0.015, 6, 18));
  for (const x of [-0.2, 0.2]) {
    const w = mesh(wheelGeo, mat("#3b2e25"));
    w.position.set(x, 0.09, 0.17);
    g.add(w);
  }
  const pot = mesh(lathe("bigpot", [[0, 0], [0.1, 0], [0.11, 0.12], [0.12, 0.13], [0, 0.12]], 20), metal("#9aa3a5", 0.45));
  pot.position.set(-0.1, 0.4, 0);
  g.add(pot);
  const steamer = makeXiaolongbao();
  steamer.position.set(0.13, 0.4, 0);
  steamer.scale.setScalar(0.8);
  g.add(steamer);
  const awning = mesh(rbox(0.66, 0.025, 0.42, 0.01), mat("#a65a4b"));
  awning.position.y = 0.78;
  g.add(awning);
  for (const x of [-0.27, 0.27]) {
    const p = mesh(geo("cartPole", () => new THREE.CylinderGeometry(0.01, 0.01, 0.38, 6)), wood);
    p.position.set(x, 0.59, -0.12);
    g.add(p);
  }
  return g;
}

/** 王冠（之後的結算演出會使用，先建立模型） */
export function makeCrown() {
  const g = new THREE.Group();
  g.name = "crown";
  const gold = metal("#d2a94f", 0.3);
  const band = mesh(geo("crownBand", () => new THREE.CylinderGeometry(0.1, 0.1, 0.06, 24, 1, true)), gold);
  band.material.side = THREE.DoubleSide;
  g.add(band);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = mesh(geo("crownSpike", () => new THREE.ConeGeometry(0.025, 0.07, 6)), gold);
    p.position.set(Math.cos(a) * 0.095, 0.06, Math.sin(a) * 0.095);
    g.add(p);
    const gem = mesh(geo("gem", () => new THREE.SphereGeometry(0.012, 8, 6)), mat(i % 2 ? "#a33f33" : "#5a7d8c", { roughness: 0.2 }));
    gem.position.set(Math.cos(a) * 0.1, 0.0, Math.sin(a) * 0.1);
    g.add(gem);
  }
  return g;
}

export function makeTrophy() {
  const g = new THREE.Group();
  g.name = "trophy";
  const gold = metal("#d2a94f", 0.28);
  const cup = mesh(lathe("trophy", [[0, 0], [0.08, 0], [0.08, 0.03], [0.03, 0.04], [0.02, 0.12], [0.03, 0.14], [0.09, 0.2], [0.1, 0.3], [0.09, 0.3], [0, 0.2]], 28), gold);
  const base = mesh(rbox(0.18, 0.05, 0.18, 0.01), mat(T.PAL.woodDark, { map: T.woodTexture(T.PAL.woodDark) }));
  base.position.y = -0.02;
  for (const s of [-1, 1]) {
    const h = mesh(geo("trophyHandle", () => new THREE.TorusGeometry(0.045, 0.01, 6, 14, Math.PI)), gold);
    h.position.set(s * 0.1, 0.24, 0);
    h.rotation.z = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(h);
  }
  g.add(cup, base);
  return g;
}

/** V5.1 機車（府城街頭最常見的風景）：粉彩色車身、坐墊、車輪、後照鏡 */
export function makeScooter(seed = 1) {
  const r = T.rng(seed * 13 + 5);
  const colors = ["#8fb3c7", "#d98f7e", "#efe3c8", "#9cc2a8", "#c9a24b", "#b6a0c8"];
  const body = mat(colors[Math.floor(r() * colors.length)], { roughness: 0.45 });
  const dark = mat("#2f2a27", { roughness: 0.7 });
  const chrome = metal("#c9ccce", 0.3);
  const g = new THREE.Group();
  g.name = "scooter";
  const wheelGeo = geo("scooterWheel", () => new THREE.CylinderGeometry(0.075, 0.075, 0.05, 16).rotateZ(Math.PI / 2));
  for (const z of [-0.2, 0.2]) {
    const w = mesh(wheelGeo, dark);
    w.position.set(0, 0.075, z);
    g.add(w);
  }
  const floor = mesh(rbox(0.16, 0.06, 0.26, 0.02), body);
  floor.position.set(0, 0.14, 0.02);
  const rear = mesh(rbox(0.19, 0.16, 0.24, 0.06), body);
  rear.position.set(0, 0.22, -0.13);
  const seat = mesh(rbox(0.15, 0.05, 0.24, 0.025), dark);
  seat.position.set(0, 0.325, -0.12);
  const shield = mesh(rbox(0.18, 0.28, 0.06, 0.04), body);
  shield.position.set(0, 0.25, 0.17);
  shield.rotation.x = -0.25;
  const stem = mesh(geo("scooterStem", () => new THREE.CylinderGeometry(0.018, 0.018, 0.16, 8)), chrome);
  stem.position.set(0, 0.42, 0.2);
  const bar = mesh(geo("scooterBar", () => new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8).rotateZ(Math.PI / 2)), dark);
  bar.position.set(0, 0.5, 0.2);
  const lamp = mesh(geo("scooterLamp", () => new THREE.SphereGeometry(0.03, 10, 8)), mat("#fff5d6", { emissive: "#ffe2a0", emissiveIntensity: 0.4 }));
  lamp.position.set(0, 0.46, 0.25);
  const fender = mesh(rbox(0.1, 0.04, 0.14, 0.02), body);
  fender.position.set(0, 0.16, 0.22);
  g.add(floor, rear, seat, shield, stem, bar, lamp, fender);
  // 後照鏡
  for (const x of [-0.11, 0.11]) {
    const m = mesh(geo("scooterMirror", () => new THREE.SphereGeometry(0.02, 8, 6)), chrome);
    m.position.set(x, 0.56, 0.18);
    g.add(m);
  }
  g.rotation.y = (r() - 0.5) * 0.3;
  return g;
}
