// 府城傳統街屋與地標（程序化建模）
// 每棟建築的區域座標：原點在地面中心，正面朝 +z
import * as THREE from "three";
import { mat, metal, rbox, geo, mesh } from "./materials.js";
import * as T from "./textures.js";
import { makeLantern, makeFoodModel, makeNoticeBoard, makePottedPlant, makeTree, makeCart, makeStallSet } from "./props.js";

export const SHOP_W = 0.92;
export const SHOP_D = 0.72;

const brickM = () => mat("#ffffff", { map: T.brickTexture("#a65a4b"), roughness: 0.9 });
const brickPaleM = () => mat("#ffffff", { map: T.brickTexture("#b9786a", "brickPale"), roughness: 0.9 });
const creamM = () => mat("#ece3d2", { roughness: 0.85 });
const woodM = () => mat("#ffffff", { map: T.woodTexture(T.PAL.wood), roughness: 0.75 });
const woodDarkM = () => mat("#ffffff", { map: T.woodTexture(T.PAL.woodDark, "woodDark"), roughness: 0.75 });

function plane(w, h, material) {
  const m = mesh(geo(`plane${w}x${h}`, () => new THREE.PlaneGeometry(w, h)), material, { cast: false });
  return m;
}

function signMaterial(text, opts) {
  return new THREE.MeshStandardMaterial({
    map: T.signTexture(text, opts),
    roughness: 0.7,
    emissive: new THREE.Color("#fff1d6"),
    emissiveMap: T.signTexture(text, opts),
    emissiveIntensity: 0.18,
  });
}

/** 立面頂部山牆（中央拱形） */
function parapetGeometry(w, h) {
  return geo(`parapet${w}${h}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(w / 2, h * 0.55);
    s.lineTo(w * 0.22, h * 0.55);
    s.quadraticCurveTo(w * 0.18, h * 1.0, 0, h * 1.0);
    s.quadraticCurveTo(-w * 0.18, h * 1.0, -w * 0.22, h * 0.55);
    s.lineTo(-w / 2, h * 0.55);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 12 });
    g.translate(0, 0, -0.025);
    return g;
  });
}

/** 屋主旗（買下店家後顯示玩家代表色） */
function ownerFlag() {
  const g = new THREE.Group();
  g.name = "ownerFlag";
  const pole = mesh(geo("flagPole", () => new THREE.CylinderGeometry(0.008, 0.008, 0.36, 6)), metal("#8c7a5e", 0.5));
  pole.position.y = 0.18;
  const flagMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8, side: THREE.DoubleSide });
  const flag = mesh(geo("flagCloth", () => {
    const p = new THREE.PlaneGeometry(0.2, 0.13, 6, 2);
    p.translate(0.1, 0, 0);
    // 布料微微起伏
    const pos = p.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 22) * 0.012);
    p.computeVertexNormals();
    return p;
  }), flagMat);
  flag.position.y = 0.29;
  flag.name = "flagCloth";
  const knob = mesh(geo("flagKnob", () => new THREE.SphereGeometry(0.014, 8, 6)), metal("#c9a24b", 0.35));
  knob.position.y = 0.365;
  g.add(pole, flag, knob);
  g.visible = false;
  g.userData.flagMat = flagMat;
  return g;
}

/**
 * 美食店街屋
 * tier: "tall"（遠側，兩層樓 + 山牆）/"mid"（側邊，矮二樓）/"low"（近側，騎樓單層）
 */
export function makeShopHouse({ name, food, tier = "tall", seed = 1 }) {
  const g = new THREE.Group();
  g.name = `shop-${name}`;
  const r = T.rng(seed);
  const W = SHOP_W, D = SHOP_D;
  const G = tier === "low" ? 0.46 : 0.55;
  const brick = r() > 0.35 ? brickM() : brickPaleM();

  // 磨石子地坪
  const floor = mesh(rbox(W, 0.04, D, 0.012), mat("#ffffff", { map: T.terrazzoTexture(), roughness: 0.7 }));
  floor.position.y = 0.02;
  g.add(floor);
  // 後牆 + 木門
  const back = mesh(rbox(W, G, 0.06, 0.012), creamM());
  back.position.set(0, G / 2, -D / 2 + 0.03);
  g.add(back);
  const door = plane(W * 0.62, G * 0.78, new THREE.MeshStandardMaterial({ map: T.doorTexture(), roughness: 0.7, emissive: "#3a2412", emissiveIntensity: 0.2 }));
  door.position.set(0, G * 0.39 + 0.04, -D / 2 + 0.062);
  g.add(door);
  // 兩側紅磚牆 / 騎樓柱
  for (const s of [-1, 1]) {
    const wall = mesh(rbox(0.07, G, D * 0.55, 0.012), brick);
    wall.position.set(s * (W / 2 - 0.035), G / 2, -D * 0.2);
    g.add(wall);
    const pillar = mesh(rbox(0.09, G, 0.09, 0.015), brick);
    pillar.position.set(s * (W / 2 - 0.045), G / 2, D / 2 - 0.05);
    g.add(pillar);
    const base = mesh(rbox(0.11, 0.06, 0.11, 0.01), mat("#b9b2a6", { roughness: 0.8 }));
    base.position.set(s * (W / 2 - 0.045), 0.03, D / 2 - 0.05);
    g.add(base);
  }
  // 招牌橫楣
  const lintel = mesh(rbox(W, 0.16, 0.08, 0.015), woodDarkM());
  lintel.position.set(0, G - 0.06, D / 2 - 0.04);
  g.add(lintel);
  const signMat = signMaterial(name, { w: 512, h: 128 });
  const sign = plane(W * 0.9, 0.13, signMat);
  sign.position.set(0, G - 0.06, D / 2 + 0.002);
  sign.name = "sign";
  g.add(sign);
  // 櫃台 + 招牌美食模型
  const counter = mesh(rbox(0.5, 0.2, 0.16, 0.015), woodM());
  counter.position.set(-0.08, 0.14, D / 2 - 0.2);
  g.add(counter);
  const counterTop = mesh(rbox(0.54, 0.02, 0.19, 0.006), mat("#d9c9ad", { roughness: 0.5 }));
  counterTop.position.set(-0.08, 0.25, D / 2 - 0.2);
  g.add(counterTop);
  const foodModel = makeFoodModel(food);
  foodModel.position.set(-0.08, 0.26, D / 2 - 0.2);
  foodModel.scale.setScalar(1.15);
  foodModel.name = "foodModel";
  foodModel.userData.food = food;
  g.add(foodModel);
  // 布招牌（直式，寫特色美食）
  const banner = new THREE.Group();
  banner.name = "banner";
  const cloth = plane(0.11, 0.3, new THREE.MeshStandardMaterial({
    map: T.signTexture(food, { w: 96, h: 256, bg: r() > 0.5 ? "#4f5f73" : "#8f4a3e", fg: "#f6efe1", border: "#f6efe1", vertical: true, font: T.FONT }),
    roughness: 0.9, side: THREE.DoubleSide,
  }));
  cloth.position.y = -0.15;
  cloth.castShadow = true;
  banner.add(cloth);
  const rod = mesh(geo("bannerRod", () => new THREE.CylinderGeometry(0.006, 0.006, 0.14, 6).rotateZ(Math.PI / 2)), woodDarkM());
  banner.add(rod);
  banner.position.set(W / 2 - 0.11, G - 0.15, D / 2 + 0.05);
  g.add(banner);
  // 紅燈籠
  const lanterns = [];
  for (const s of [-1, 1]) {
    if (s > 0 && tier === "low") continue;
    const l = makeLantern(0.6);
    l.position.set(s * (W / 2 - 0.16), G - 0.14, D / 2 + 0.02);
    if (s > 0) l.position.x -= 0.1;
    g.add(l);
    lanterns.push(l);
  }

  let top = G;
  if (tier === "tall" || tier === "mid") {
    const U = tier === "tall" ? 0.5 : 0.32;
    const upper = mesh(rbox(W, U, D * 0.92, 0.015), brick);
    upper.position.set(0, G + U / 2, -D * 0.04);
    g.add(upper);
    const facade = plane(W * 0.84, U * 0.86, new THREE.MeshStandardMaterial({ map: T.windowTexture(r() > 0.5 ? "#e9dfcf" : "#dfe3dc"), roughness: 0.85 }));
    facade.position.set(0, G + U / 2, -D * 0.04 + D * 0.46 + 0.002);
    g.add(facade);
    // 簷口線腳
    const cornice = mesh(rbox(W + 0.04, 0.035, D * 0.95, 0.01), creamM());
    cornice.position.set(0, G + U, -D * 0.04);
    g.add(cornice);
    const P = tier === "tall" ? 0.24 : 0.14;
    const parapet = mesh(parapetGeometry(W, P), creamM());
    parapet.position.set(0, G + U + 0.017, -D * 0.04 + D * 0.46 - 0.03);
    g.add(parapet);
    // 山牆中央小圓窗
    const medallion = mesh(geo("medal", () => new THREE.TorusGeometry(0.04, 0.012, 8, 20)), mat("#a65a4b"));
    medallion.position.set(0, G + U + P * 0.55, -D * 0.04 + D * 0.46 + 0.01);
    g.add(medallion);
    top = G + U + P;
  } else {
    // 單層騎樓：斜瓦頂
    const roof = mesh(rbox(W + 0.06, 0.04, D * 0.7, 0.01), mat("#ffffff", { map: T.roofTileTexture(), roughness: 0.85 }));
    roof.position.set(0, G + 0.07, -D * 0.12);
    roof.rotation.x = 0.28;
    g.add(roof);
    const ridge = mesh(rbox(W + 0.08, 0.05, 0.06, 0.015), mat("#7c5146"));
    ridge.position.set(0, G + 0.15, -D * 0.4);
    g.add(ridge);
    top = G + 0.17;
  }
  // 屋主旗
  const flag = ownerFlag();
  flag.position.set(W / 2 - 0.12, top - 0.02, tier === "low" ? -D * 0.35 : -D * 0.1);
  g.add(flag);
  g.userData = { signMat, flag, lanterns, banner, food: foodModel, height: top, signY: G - 0.06 };
  return g;
}

// ------------------------------------------------------------------ 地標
function hipRoof(w, d, h, color = "#5f6b66") {
  // 四坡屋頂（帶簷口起翹感）
  const g = new THREE.Group();
  const tileM = mat("#ffffff", { map: T.roofTileTexture(color), roughness: 0.8 });
  const r = mesh(geo(`hip${w}${d}${h}`, () => {
    const c = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
    c.rotateY(Math.PI / 4);
    return c;
  }), tileM);
  r.scale.set(w, h, d);
  r.position.y = h / 2;
  g.add(r);
  const eave = mesh(rbox(w * 1.02, 0.03, d * 1.02, 0.012), mat(color));
  g.add(eave);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tip = mesh(geo("eaveTip", () => new THREE.ConeGeometry(0.02, 0.09, 5)), mat("#3f4644"));
    tip.position.set(sx * w * 0.5, 0.03, sz * d * 0.5);
    tip.rotation.set(sz * 0.6, 0, -sx * 0.6);
    g.add(tip);
  }
  return g;
}

function landmarkSign(text, w = 0.6, h = 0.13) {
  const s = plane(w, h, signMaterial(text, { w: 512, h: 112, bg: "#3d3a36", fg: "#e9cf8f", border: "#a65a4b" }));
  s.name = "sign";
  return s;
}

/** 臺南火車站（起點） */
export function makeStation() {
  const g = new THREE.Group();
  g.name = "landmark-station";
  const white = mat("#ece6da", { roughness: 0.8 });
  const body = mesh(rbox(1.3, 0.7, 0.75, 0.02), white);
  body.position.y = 0.35;
  g.add(body);
  const facade = plane(1.2, 0.5, new THREE.MeshStandardMaterial({ map: T.windowTexture("#ece6da", "#6b5a48", "stationWin"), roughness: 0.8 }));
  facade.position.set(0, 0.32, 0.377);
  g.add(facade);
  const tower = mesh(rbox(0.5, 0.36, 0.5, 0.02), white);
  tower.position.set(0, 0.88, 0);
  g.add(tower);
  const roof = hipRoof(0.6, 0.6, 0.22, "#8f5c4f");
  roof.position.set(0, 1.06, 0);
  g.add(roof);
  const clock = mesh(geo("clock", () => new THREE.CylinderGeometry(0.1, 0.1, 0.02, 24).rotateX(Math.PI / 2)), mat("#f6efe1", { emissive: "#fff3d6", emissiveIntensity: 0.25 }));
  clock.position.set(0, 0.9, 0.26);
  g.add(clock);
  for (const a of [0, 1]) {
    const hand = mesh(rbox(0.012, a ? 0.08 : 0.06, 0.008, 0.003), mat("#3b2e25"));
    hand.position.set(0, 0.9 + (a ? 0.03 : 0), 0.275);
    hand.rotation.z = a ? 0 : 1.2;
    g.add(hand);
  }
  const s = landmarkSign("臺南車站", 0.7, 0.13);
  s.position.set(0, 0.62, 0.38);
  g.add(s);
  const porch = mesh(rbox(1.36, 0.04, 0.2, 0.01), mat("#7c5146"));
  porch.position.set(0, 0.55, 0.45);
  g.add(porch);
  for (const x of [-0.55, -0.2, 0.2, 0.55]) {
    const c = mesh(rbox(0.05, 0.53, 0.05, 0.01), white);
    c.position.set(x, 0.265, 0.5);
    g.add(c);
  }
  return g;
}

/** 樓閣（赤崁樓 / 孔廟 / 水仙宮） */
export function makePavilion(name, { wallColor = "#a65a4b", roof = "#5f6b66" } = {}) {
  const g = new THREE.Group();
  g.name = "landmark-" + name;
  const base = mesh(rbox(0.95, 0.14, 0.75, 0.02), mat("#ffffff", { map: T.stoneTexture(), roughness: 0.9 }));
  base.position.y = 0.07;
  g.add(base);
  const red = mat("#9e4a3c", { roughness: 0.6 });
  for (const x of [-0.36, -0.12, 0.12, 0.36]) for (const z of [-0.25, 0.25]) {
    const c = mesh(geo("col", () => new THREE.CylinderGeometry(0.025, 0.025, 0.4, 10)), red);
    c.position.set(x, 0.34, z);
    g.add(c);
  }
  const wall = mesh(rbox(0.7, 0.36, 0.42, 0.01), mat(wallColor === "#a65a4b" ? "#e9dfcf" : wallColor));
  wall.position.y = 0.32;
  g.add(wall);
  const roof1 = hipRoof(1.0, 0.8, 0.18, roof);
  roof1.position.y = 0.54;
  g.add(roof1);
  const upper = mesh(rbox(0.5, 0.2, 0.36, 0.01), red);
  upper.position.y = 0.72;
  g.add(upper);
  const roof2 = hipRoof(0.72, 0.56, 0.22, roof);
  roof2.position.y = 0.82;
  g.add(roof2);
  const ridge = mesh(geo("ridgeOrn", () => new THREE.SphereGeometry(0.035, 10, 8)), metal("#c9a24b", 0.4));
  ridge.position.y = 1.06;
  g.add(ridge);
  const s = landmarkSign(name, 0.42, 0.1);
  s.position.set(0, 0.72, 0.181);
  g.add(s);
  for (const x of [-0.3, 0.3]) {
    const l = makeLantern(0.5);
    l.position.set(x, 0.52, 0.34);
    g.add(l);
  }
  return g;
}

/** 安平古堡：紅磚城牆 + 白色瞭望塔 */
export function makeFort(name) {
  const g = new THREE.Group();
  g.name = "landmark-fort";
  const brick = brickM();
  const wall = mesh(rbox(0.95, 0.32, 0.65, 0.02), brick);
  wall.position.y = 0.16;
  g.add(wall);
  for (let i = 0; i < 6; i++) {
    const m = mesh(rbox(0.09, 0.08, 0.09, 0.01), brick);
    m.position.set(-0.4 + i * 0.16, 0.36, 0.28);
    g.add(m);
  }
  const tower = mesh(geo("fortTower", () => new THREE.CylinderGeometry(0.17, 0.19, 0.42, 16)), mat("#ece6da"));
  tower.position.set(0.12, 0.53, -0.08);
  g.add(tower);
  const cap = mesh(geo("fortCap", () => new THREE.ConeGeometry(0.22, 0.2, 16)), mat("#a65a4b"));
  cap.position.set(0.12, 0.84, -0.08);
  g.add(cap);
  const s = landmarkSign(name, 0.5, 0.1);
  s.position.set(0, 0.18, 0.33);
  g.add(s);
  return g;
}

/** 市集攤位（國華街 / 伴手禮） */
export function makeMarket(name, seed = 3) {
  const g = new THREE.Group();
  g.name = "landmark-market";
  const cart = makeCart(seed);
  cart.position.set(-0.15, 0, 0);
  g.add(cart);
  const crate = mesh(rbox(0.22, 0.14, 0.18, 0.01), woodM());
  crate.position.set(0.32, 0.07, 0.05);
  g.add(crate);
  const r = T.rng(seed);
  for (let i = 0; i < 5; i++) {
    const fruit = mesh(geo("fruit", () => new THREE.SphereGeometry(0.035, 10, 8)), mat(["#d9726a", "#e6b85a", "#a9c47e"][i % 3]));
    fruit.position.set(0.26 + (i % 3) * 0.05, 0.16, 0.0 + Math.floor(i / 3) * 0.06 + r() * 0.01);
    g.add(fruit);
  }
  const post = mesh(rbox(0.04, 0.6, 0.04, 0.01), woodDarkM());
  post.position.set(0.38, 0.3, -0.2);
  g.add(post);
  const s = plane(0.36, 0.12, signMaterial(name, { w: 384, h: 128 }));
  s.position.set(0.38, 0.62, -0.17);
  s.name = "sign";
  g.add(s);
  return g;
}

/** 神農街燈籠牌樓 */
export function makeLanternArch(name) {
  const g = new THREE.Group();
  g.name = "landmark-arch";
  const wood = woodDarkM();
  for (const x of [-0.38, 0.38]) {
    const p = mesh(rbox(0.06, 0.8, 0.06, 0.012), wood);
    p.position.set(x, 0.4, 0);
    g.add(p);
  }
  const beam = mesh(rbox(0.92, 0.07, 0.08, 0.015), wood);
  beam.position.y = 0.8;
  g.add(beam);
  const s = landmarkSign(name, 0.5, 0.12);
  s.position.set(0, 0.68, 0.042);
  g.add(s);
  const sb = mesh(rbox(0.54, 0.15, 0.03, 0.01), wood);
  sb.position.set(0, 0.68, 0.02);
  g.add(sb);
  for (let i = 0; i < 4; i++) {
    const l = makeLantern(0.55, i % 2 ? "#c9894a" : "#b8473a");
    l.position.set(-0.3 + i * 0.2, 0.55, 0.06);
    g.add(l);
  }
  return g;
}

/** 藍晒圖文創牆 */
export function makeBlueprintWall(name) {
  const g = new THREE.Group();
  g.name = "landmark-blueprint";
  const wall = mesh(rbox(0.95, 0.5, 0.08, 0.015), mat("#dfe3dc"));
  wall.position.y = 0.25;
  g.add(wall);
  const art = plane(0.88, 0.42, new THREE.MeshStandardMaterial({ map: T.blueprintTexture(), roughness: 0.8 }));
  art.position.set(0, 0.26, 0.042);
  g.add(art);
  const chair = mesh(rbox(0.16, 0.04, 0.16, 0.01), woodM());
  chair.position.set(0.25, 0.16, 0.2);
  g.add(chair);
  const back = mesh(rbox(0.16, 0.16, 0.03, 0.01), woodM());
  back.position.set(0.25, 0.25, 0.13);
  g.add(back);
  const s = landmarkSign(name, 0.4, 0.09);
  s.position.set(-0.22, 0.56, 0.0);
  const sp = mesh(rbox(0.44, 0.11, 0.03, 0.01), mat("#3d3a36"));
  sp.position.set(-0.22, 0.56, -0.017);
  g.add(sp, s);
  return g;
}

/** 休息站：長椅 + 樹 + 茶壺 */
export function makeRestStop() {
  const g = new THREE.Group();
  g.name = "landmark-rest";
  const bench = mesh(rbox(0.5, 0.04, 0.16, 0.01), woodM());
  bench.position.set(-0.1, 0.18, 0.1);
  g.add(bench);
  for (const x of [-0.3, 0.1]) {
    const leg = mesh(rbox(0.04, 0.16, 0.14, 0.01), woodDarkM());
    leg.position.set(x, 0.08, 0.1);
    g.add(leg);
  }
  const tree = makeTree(5, 0.75);
  tree.position.set(0.3, 0, -0.15);
  g.add(tree);
  const pot = makePottedPlant(4, 1);
  pot.position.set(-0.35, 0, -0.15);
  g.add(pot);
  return g;
}

/** 任務格旁：告示欄 + 小盆栽 */
export function makeTaskCorner(name, seed) {
  const g = new THREE.Group();
  g.name = "landmark-task";
  const n = makeNoticeBoard(name);
  g.add(n);
  const p = makePottedPlant(seed, 0.9);
  p.position.set(0.36, 0, 0.1);
  g.add(p);
  return g;
}

/** 後景街屋（降低飽和度與細節） */
export function makeBackgroundBuilding(w, h, d, seed) {
  const g = new THREE.Group();
  const r = T.rng(seed);
  const colors = ["#c9b8a6", "#bfa596", "#c4bdb0", "#b7a99a", "#c2ad9b", "#aeb3ab"];
  const body = mesh(rbox(w, h, d, 0.02), mat(colors[Math.floor(r() * colors.length)], { roughness: 0.95 }), { cast: true, receive: true });
  body.position.y = h / 2;
  g.add(body);
  const winM = mat("#9aa29e", { roughness: 0.6 });
  const rows = Math.max(1, Math.floor((h - 0.3) / 0.45));
  const cols = Math.max(1, Math.floor(w / 0.35));
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const win = plane(0.14, 0.2, winM);
    win.position.set(-w / 2 + (j + 0.5) * (w / cols), 0.45 + i * 0.45, d / 2 + 0.002);
    g.add(win);
  }
  const cap = mesh(rbox(w + 0.06, 0.06, d + 0.06, 0.015), mat("#d8cfc0"));
  cap.position.y = h;
  g.add(cap);
  if (r() > 0.5) {
    const tank = mesh(geo("tank", () => new THREE.CylinderGeometry(0.1, 0.1, 0.2, 10)), mat("#b5b2aa"));
    tank.position.set((r() - 0.5) * w * 0.6, h + 0.13, 0);
    g.add(tank);
  }
  return g;
}

export { makeStallSet };
