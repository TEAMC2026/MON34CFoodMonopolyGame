// 府城街市 3D 棋盤（Three.js）
// 對外介面與 2D Board 相同：update(state, positions)、hop(id)、highlight(index, cls, ms)、clearHighlights()
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";
import { mat, rbox, geo, mesh } from "./materials.js";
import * as T from "./textures.js";
import * as P from "./props.js";
import * as B from "./buildings.js";
import { buildCharacter } from "./characters.js";
import { bakeStatic, bakeLocal, pickProxy } from "./batching.js";
import { Tweens, nowSec } from "./fx.js";
import { CharacterRig } from "./rig.js";
import { Environment } from "./environment.js";
import { Performer } from "./performer.js";
import { CameraDirector } from "./director.js";
import { sfx } from "../sfx.js";

const sfxStep = () => sfx.step();

const UNIT = 1;              // 1 個遊戲格 = 1 場景單位
const BASE_TOP = 0.25;       // 地台厚度約 0.25 單位
const FLOOR_Y = 0.262;       // 中央磨石子地面上方（地面彩繪 / 標籤放這個高度）
const TILE_TOP = 0.33;
const BOARD_HX = 4.8;        // 棋盤外緣（半寬）
const BOARD_HZ = 2.8;
const SIDE_TIER = { top: "tall", left: "mid", right: "low", bottom: "low" };
const TIER_SCALE = { tall: 1, mid: 0.8, low: 0.6 };
const DEG = Math.PI / 180;
const VIEWS = ["tilt", "chase", "front", "orbit", "top", "pano"];
const isActorView = (v) => v === "chase" || v === "front"; // 以目前玩家為主的視角（跟隨 / 前方）

function tileSide(t) {
  if (t.row === 0) return "top";
  if (t.row === 4) return "bottom";
  return t.col === 0 ? "left" : "right";
}
const OUTWARD = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] };
// 店面朝向：遠側與兩側朝向棋盤，近側朝向鏡頭（避免背對玩家）
// 所有店面都朝向棋盤（V4.2：近側店面也轉向棋盤，選擇購買時才能從正面拍到店門與角色）
const FACING = { top: 0, bottom: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };

function travelDir(i, n) {
  // 依格號判斷前進方向（順時針）
  if (i < 8) return 0;                 // +x
  if (i < 12) return Math.PI / 2;      // +z
  if (i < 20) return Math.PI;          // -x
  return -Math.PI / 2;                 // -z
}

function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

export function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (e) {
    return false;
  }
}

export class Board3D {
  /**
   * @param {HTMLElement} container 放置 canvas 的容器
   * @param {object} meta /api/meta 回傳的資料（棋盤、角色）
   * @param {object} opts {onTileClick(index), shouldAnimate(), onContextLost(), quality}
   */
  constructor(container, meta, opts = {}) {
    this.container = container;
    this.meta = meta;
    this.opts = opts;
    this.tiles = [];          // {mesh, label, tex, key, landmark, data}
    this.tokens = new Map();  // playerId -> token
    this.tokenKey = "";
    this.highlights = [];
    this.lastState = null;
    this.view = "tilt";       // tilt（45° 斜俯視）/ top（頂視）
    this.zoom = 1;
    this.pan = new THREE.Vector2(0, 0);
    this.azimuth = 0;
    this.quality = opts.quality || "high";
    this.frame = 0;
    this.visible = true;
    this.disposed = false;
    this.tweens = new Tweens();          // V3.0：事件演出的補間動畫
    this.ambient = opts.ambient !== false; // V3.0：待機 / 環境動畫（減少動態效果時關閉）
    this.dimLevel = 1;
    this.floorY = FLOOR_Y;
    this.tileTop = TILE_TOP;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    T.setMaxAnisotropy(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    const canvas = this.renderer.domElement;
    canvas.className = "board3d-canvas";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "府城美食大富翁 3D 棋盤（文字版棋盤資訊請使用「2D」切換或螢幕閱讀器）");
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (this.opts.onContextLost) this.opts.onContextLost();
    });
    container.appendChild(canvas);

    this.tip = document.createElement("div");
    this.tip.className = "b3-tip";
    this.tip.hidden = true;
    container.appendChild(this.tip);

    this.scene = new THREE.Scene();
    this.scene.background = T.skyTexture();
    this.scene.fog = new THREE.Fog("#dcd8cc", 18, 46);
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 120);
    this.camState = null;     // 目前（平滑後）的鏡頭參數
    this.detail = new THREE.Group();   // 後景裝飾（低效能模式隱藏部分）
    this.detail.name = "detail";
    this.scene.add(this.detail);

    this.buildLights();
    this.buildGround();
    this.buildBoard();
    this.buildCenter();
    this.buildStreet();
    this.buildBackground();
    this.bake();
    this.env = new Environment(this);
    this.env.setAmbient(this.ambient);
    if (opts.timeMode) this.env.setMode(opts.timeMode);
    this.performer = new Performer(this);
    this.director = new CameraDirector(this);   // V4.0：事件鏡頭
    this.autoCamPref = opts.autoCam !== false;
    this.director.enabled = this.autoCamPref && this.ambient;
    this.followId = null;
    this.setQuality(this.quality);
    this.bindInput();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ================================================================ 場景建構
  buildLights() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.32;
    pm.dispose();
    // 偏冷色調環境光補足陰影
    this.hemi = new THREE.HemisphereLight("#dfe7ef", "#a89580", 0.8);
    this.scene.add(this.hemi);
    // 主光源：左前上方
    const key = new THREE.DirectionalLight("#ffe6c6", 3.1);
    key.position.set(-7, 12, 8);
    key.target.position.set(0, 0, 0);
    key.castShadow = true;
    const sc = key.shadow.camera;
    sc.left = -9; sc.right = 9; sc.top = 7; sc.bottom = -7; sc.near = 2; sc.far = 40;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
    this.key = key;
    this.scene.add(key, key.target);
    // 鏡頭對側輪廓光
    this.rim = new THREE.DirectionalLight("#d4e2ff", 1.15);
    this.rim.position.set(5, 6, -10);
    this.scene.add(this.rim);
  }

  buildGround() {
    const paver = mesh(new THREE.PlaneGeometry(80, 80), mat("#ffffff", { map: T.paverTexture(), roughness: 0.95 }), { cast: false });
    paver.rotation.x = -Math.PI / 2;
    this.groundMats = [paver.material];
    this.scene.add(paver);
    // 街道（棋盤周圍）：V5.1 改為府城常見的紅磚人行道
    const stone = mesh(new THREE.PlaneGeometry(13.2, 9.4), mat("#ffffff", { map: T.brickPaveTexture(), roughness: 0.92 }), { cast: false });
    stone.rotation.x = -Math.PI / 2;
    this.groundMats.push(stone.material);
    stone.position.y = 0.004;
    this.scene.add(stone);
    const curbM = mat("#a49d92", { roughness: 0.9 });
    for (const [w, d, x, z] of [[13.4, 0.12, 0, -4.76], [13.4, 0.12, 0, 4.76], [0.12, 9.6, -6.66, 0], [0.12, 9.6, 6.66, 0]]) {
      const c = mesh(rbox(w, 0.05, d, 0.015), curbM);
      c.position.set(x, 0.025, z);
      this.scene.add(c);
    }
  }

  buildBoard() {
    // 地台（木框）＋ 磨石子面
    const frame = mesh(rbox(BOARD_HX * 2, 0.21, BOARD_HZ * 2, 0.06, 3), mat("#ffffff", { map: T.woodTexture("#7a573d", "boardWood"), roughness: 0.7 }));
    frame.position.y = 0.105;
    this.scene.add(frame);
    const terr = T.terrazzoTexture().clone();
    terr.needsUpdate = true;
    terr.repeat.set(4, 2.2);
    terr.wrapS = terr.wrapT = THREE.RepeatWrapping;
    const top = mesh(rbox(BOARD_HX * 2 - 0.24, 0.05, BOARD_HZ * 2 - 0.24, 0.02), mat("#ffffff", { map: terr, roughness: 0.6 }));
    top.position.y = BASE_TOP - 0.02;
    this.scene.add(top);
    // V5.1 府城美食古地圖（棋盤內圈）：古紙、台江內海、運河、城牆、地標與小吃插畫，外框為花磚
    const mapPlane = mesh(new THREE.PlaneGeometry(7.06, 3.06),
      new THREE.MeshStandardMaterial({ map: T.foodMapTexture(), roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1 }), { cast: false });
    mapPlane.rotation.x = -Math.PI / 2;
    mapPlane.position.y = BASE_TOP + 0.007;
    mapPlane.name = "foodMap";
    this.scene.add(mapPlane);
    // 銅條收邊
    const brass = mat("#b8934f", { roughness: 0.4, metalness: 0.6 });
    for (const [w, d, x, z] of [[BOARD_HX * 2 - 0.2, 0.025, 0, -BOARD_HZ + 0.12], [BOARD_HX * 2 - 0.2, 0.025, 0, BOARD_HZ - 0.12], [0.025, BOARD_HZ * 2 - 0.2, -BOARD_HX + 0.12, 0], [0.025, BOARD_HZ * 2 - 0.2, BOARD_HX - 0.12, 0]]) {
      const b = mesh(rbox(w, 0.02, d, 0.008), brass, { cast: false });
      b.position.set(x, BASE_TOP + 0.01, z);
      this.scene.add(b);
    }

    const tileGeo = rbox(0.94, 0.07, 0.94, 0.03, 3);
    const labelGeo = new THREE.PlaneGeometry(0.9, 0.9);
    labelGeo.rotateX(-Math.PI / 2);
    this.pickables = [];
    for (const t of this.meta.board) {
      const x = (t.col - 4) * UNIT, z = (t.row - 2) * UNIT;
      const side = tileSide(t);
      const color = T.TILE_COLORS[t.type];
      const tm = mat(T.shade(color, 0.05), { roughness: 0.75 }).clone();
      const tileMesh = mesh(tileGeo, tm, { name: `tile-${t.index}` });
      tileMesh.position.set(x, TILE_TOP - 0.035, z);
      tileMesh.userData.tileIndex = t.index;
      tileMesh.userData.dynamic = true;
      this.scene.add(tileMesh);
      const dir = travelDir(t.index, this.meta.board.length);
      const tex = T.tileLabelTexture(t, { dir });
      const labelMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
      const label = new THREE.Mesh(labelGeo, labelMat);
      label.position.set(x, TILE_TOP + 0.002, z);
      label.receiveShadow = true;
      label.userData.tileIndex = t.index;
      label.userData.dynamic = true;
      this.scene.add(label);
      this.pickables.push(tileMesh, label);
      this.tiles.push({ data: t, mesh: tileMesh, mat: tm, label, tex, key: "", side, dir, landmark: null });
    }
  }

  buildCenter() {
    // 中央：銅錢與地契展示台
    const g = new THREE.Group();
    g.name = "centerStage";
    const y0 = BASE_TOP;
    const base = mesh(rbox(3.0, 0.1, 1.15, 0.02), mat("#ffffff", { map: T.brickTexture("#a65a4b"), roughness: 0.9 }));
    base.position.y = y0 + 0.05;
    const slab = mesh(rbox(3.15, 0.05, 1.3, 0.02, 3), mat("#ffffff", { map: T.woodTexture("#8a6345"), roughness: 0.55 }));
    slab.position.y = y0 + 0.125;
    g.add(base, slab);
    const top = y0 + 0.15;
    this.stageTop = top;
    // 後排：美食展示模型
    const foods = [P.makeXiaolongbao(), P.makeWanguo(), P.makeShrimpRoll(), P.makeBeefSoup()];
    foods.forEach((f, i) => {
      f.position.set(-1.05 + i * 0.7, top, -0.3);
      f.scale.setScalar(1.25);
      g.add(f);
      const plaque = mesh(geo("plaque", () => new THREE.PlaneGeometry(0.4, 0.09)),
        new THREE.MeshStandardMaterial({ map: T.signTexture(["小籠包", "碗粿", "蝦捲", "牛肉湯"][i], { w: 256, h: 64, bg: "#f6efe1", fg: "#5e4230", border: "#c9a24b" }), roughness: 0.8 }), { cast: false });
      plaque.rotation.x = -Math.PI / 2 + 0.5;
      plaque.position.set(-1.05 + i * 0.7, top + 0.035, -0.05);
      g.add(plaque);
    });
    // 前排：銅錢、骰子、印章、地契
    const stacks = [[-1.25, 0.28, 7], [-1.05, 0.38, 5], [-1.2, 0.48, 3], [-0.95, 0.2, 4]];
    stacks.forEach(([x, z, n], i) => {
      const s = P.makeCoinStack(n, i + 3);
      s.position.set(x, top, z);
      g.add(s);
    });
    const loose = P.makeCoin();
    loose.position.set(-0.78, top + 0.004, 0.42);
    loose.rotation.set(0.05, 0.4, 0.08);
    g.add(loose);
    this.dice = P.makeDice(0.26);
    this.dice.position.set(-0.35, top + 0.13, 0.32);
    this.dice.rotation.y = 0.5;
    g.add(this.dice);
    const seal = P.makeSealStamp();
    seal.position.set(0.15, top, 0.36);
    g.add(seal);
    const deed = P.makeDeedScroll();
    deed.position.set(0.72, top + 0.002, 0.3);
    deed.rotation.y = -0.25;
    deed.scale.setScalar(1.15);
    g.add(deed);
    const deed2 = P.makeDeedScroll();
    deed2.position.set(1.12, top + 0.035, 0.36);
    deed2.rotation.y = 0.35;
    deed2.scale.setScalar(0.85);
    g.add(deed2);
    // 中央標題（地面彩繪，跟著展示台一起轉向）
    const title = mesh(new THREE.PlaneGeometry(2.4, 0.34),
      new THREE.MeshStandardMaterial({ map: T.signTexture("府城美食探索圖", { w: 1024, h: 144, bg: "#efe6d6", fg: "#7f4136", border: "#c9a24b" }), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }), { cast: false });
    title.rotation.x = -Math.PI / 2;
    title.position.set(0, FLOOR_Y, 0.92);
    g.add(title);
    // 展示台整組可旋轉（直式畫面時轉 90°），只在群組內部合併網格
    g.userData.dynamic = true;
    this.scene.add(g);
    bakeLocal(g, new Set([this.dice]));
    this.stage = g;

    // 公開卡槽：任務卡 / 事件卡（標籤永遠朝向玩家）
    this.decks = [];
    for (const [kind, x, text, col] of [["task", -2.4, "美食任務卡", "#6f8b74"], ["event", 2.4, "美食事件卡", "#a65a4b"]]) {
      const deck = P.makeDeck(kind);
      deck.position.set(x, BASE_TOP, -0.05);
      deck.scale.setScalar(1.3);
      deck.userData.dynamic = true;
      bakeLocal(deck);
      const lab = mesh(geo("deckLabel", () => new THREE.PlaneGeometry(0.9, 0.22)),
        new THREE.MeshStandardMaterial({ map: T.signTexture(text, { w: 512, h: 124, bg: "#f6efe1", fg: col, border: col, font: T.FONT }), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }), { cast: false });
      lab.rotation.x = -Math.PI / 2;
      lab.position.set(x, FLOOR_Y, 0.62);
      lab.userData.dynamic = true;
      this.scene.add(deck, lab);
      this.decks.push({ deck, label: lab, x });
      if (kind === "task") this.taskDeck = deck; else this.eventDeck = deck;
    }
  }

  buildStreet() {
    // 依格子位置在棋盤外側放置店面 / 地標
    const D = B.SHOP_D;
    const landmarkFor = (t, tier) => {
      switch (t.index) {
        case 4: return B.makePavilion("赤崁樓");
        case 6: return B.makeMarket("國華街", 6);
        case 10: return B.makeFort("安平古堡");
        case 15: return B.makePavilion("水仙宮", { roof: "#7c5146" });
        case 18: return B.makeLanternArch("神農街");
        case 19: return B.makeMarket("伴手禮", 19);
        default: break;
      }
      if (t.type === "task") return B.makeTaskCorner("美食任務", t.index);
      if (t.type === "event") return B.makeTaskCorner("美食事件", t.index);
      return null;
    };
    for (const tile of this.tiles) {
      const t = tile.data;
      const side = tile.side;
      const tier = SIDE_TIER[side];
      const corner = [0, 8, 12, 20].includes(t.index);
      let obj;
      if (corner) {
        obj = {
          0: () => B.makeStation(),
          8: () => B.makePavilion("孔廟", { roof: "#7c5146" }),
          12: () => B.makeRestStop(),
          20: () => B.makeBlueprintWall("藍晒圖"),
        }[t.index]();
        const sx = t.col === 0 ? -1 : 1, sz = t.row === 0 ? -1 : 1;
        const near = sz > 0;
        obj.position.set(sx * (BOARD_HX + 0.62), 0, sz * (BOARD_HZ + 0.58));
        obj.rotation.y = near ? 0 : (sx < 0 ? Math.PI / 4 : -Math.PI / 4);
        if (near) obj.scale.setScalar(t.index === 12 ? 0.9 : 0.75);
      } else if (t.type === "store") {
        obj = B.makeShopHouse({ name: t.name, food: t.food, tier, seed: t.index * 7 + 3 });
      } else {
        obj = landmarkFor(t, tier);
        if (obj) obj.scale.setScalar(TIER_SCALE[tier] * (t.type === "task" || t.type === "event" ? 1.15 : 1));
      }
      if (!obj) continue;
      if (!corner) {
        const [ox, oz] = OUTWARD[side];
        const dist = (side === "top" || side === "bottom" ? BOARD_HZ : BOARD_HX) + 0.08 + D / 2;
        const x = (t.col - 4) * UNIT, z = (t.row - 2) * UNIT;
        obj.position.set(ox ? ox * dist : x, 0, oz ? oz * dist : z);
        obj.rotation.y = FACING[side];
      }
      tile.landmark = obj;
      this.scene.add(obj);
      const proxy = pickProxy(obj, t.index);
      if (proxy) { this.scene.add(proxy); this.pickables.push(proxy); }
    }
  }

  buildBackground() {
    const r = T.rng(2026);
    const d = this.detail;
    // 遠側（棋盤後方）高樓街屋
    let x = -10;
    while (x < 10) {
      const w = 0.9 + r() * 0.8;
      const b = B.makeBackgroundBuilding(w, 1.6 + r() * 1.8, 1.2, Math.floor(r() * 1000));
      b.position.set(x + w / 2, 0, -5.6 - r() * 0.4);
      this.scene.add(b);
      x += w + 0.05;
    }
    // 左側後景
    let z = -4.6;
    while (z < 4.5) {
      const w = 0.9 + r() * 0.6;
      const b = B.makeBackgroundBuilding(w, 1.2 + r() * 1.2, 1.1, Math.floor(r() * 1000));
      b.position.set(-7.5 - r() * 0.3, 0, z + w / 2);
      b.rotation.y = Math.PI / 2;
      this.scene.add(b);
      z += w + 0.05;
    }
    // 右側後景（較矮）
    z = -4.6;
    while (z < 4.5) {
      const w = 0.9 + r() * 0.6;
      const b = B.makeBackgroundBuilding(w, 0.8 + r() * 0.7, 1.1, Math.floor(r() * 1000));
      b.position.set(7.5 + r() * 0.3, 0, z + w / 2);
      b.rotation.y = -Math.PI / 2;
      this.scene.add(b);
      z += w + 0.05;
    }
    // 行道樹（遠側街道）
    for (let i = 0; i < 7; i++) {
      const t = P.makeTree(i + 10, 1.0 + r() * 0.3);
      t.position.set(-6 + i * 2, 0, -4.35);
      d.add(t);
    }
    for (const zz of [-2.5, 0.5, 3.2]) {
      const t = P.makeTree(zz * 10 + 40, 0.9);
      t.position.set(-6.15, 0, zz);
      d.add(t);
    }
    // 燈籠串（遠側街道上方）
    for (let i = 0; i < 3; i++) {
      const a = new THREE.Vector3(-5 + i * 3.5, 1.95, -4.45);
      const b = new THREE.Vector3(-1.6 + i * 3.5, 1.95, -4.45);
      d.add(P.makeLanternString(a, b, 7, 0.22));
    }
    this.lampPoints = [];
    for (const xx of [-5.2, -1.7, 1.8, 5.3]) {
      this.lampPoints.push(new THREE.Vector3(xx, 1.86, -4.45));
      const lamp = P.makeStreetLamp();
      lamp.position.set(xx, 0, -4.45);
      lamp.scale.setScalar(1.6);
      d.add(lamp);
    }
    // V5.1 府城街景：兩側外街的燈籠串、路邊停放的機車
    for (const sx of [-1, 1]) {
      d.add(P.makeLanternString(new THREE.Vector3(sx * 6.45, 1.95, -3.9), new THREE.Vector3(sx * 6.45, 1.95, -0.3), 6, 0.2));
      d.add(P.makeLanternString(new THREE.Vector3(sx * 6.45, 1.95, 0.4), new THREE.Vector3(sx * 6.45, 1.95, 3.9), 6, 0.2));
    }
    const scooterSpots = [[-6.5, -3.5, 0], [-6.5, 1.35, 0], [6.35, -0.7, Math.PI], [6.35, 3.0, Math.PI], [-3.0, -4.05, Math.PI / 2], [1.0, -4.05, -Math.PI / 2], [3.05, -4.05, Math.PI / 2]];
    scooterSpots.forEach(([x, z, ry], i) => {
      const sc = P.makeScooter(i + 1);
      sc.position.set(x, 0, z);
      sc.rotation.y += ry;
      sc.scale.setScalar(1.15);
      d.add(sc);
    });
    // 近側：只放低矮的盆栽、攤販桌椅
    for (let i = 0; i < 9; i++) {
      const p = P.makePottedPlant(i + 3, 1.1);
      p.position.set(-5.8 + i * 1.45, 0, 4.25);
      d.add(p);
    }
    const st1 = P.makeStallSet(4);
    st1.position.set(-6.1, 0, 2.2);
    const st2 = P.makeStallSet(8);
    st2.position.set(6.1, 0, -2.6);
    const cart = P.makeCart(5);
    cart.position.set(6.0, 0, 1.4);
    cart.rotation.y = -Math.PI / 2;
    const menu = P.makeMenuBoard("府城小吃");
    menu.position.set(-5.95, 0, -1.2);
    menu.rotation.y = Math.PI / 2;
    d.add(st1, st2, cart, menu);
  }

  /** 合併靜態網格（降低 draw call，讓一般筆電與手機也能順暢執行） */
  bake() {
    const roots = this.scene.children.filter((c) => c !== this.detail && !c.isLight && !c.userData.dynamic);
    bakeStatic(roots, this.scene);
    const keepNames = new Set(["plant", "stall", "scooter"]); // V5.1 機車在低畫質也顯示
    this.detailKeep = new THREE.Group();
    this.detailKeep.name = "detailKeepBaked";
    this.detailExtra = new THREE.Group();
    this.detailExtra.name = "detailExtraBaked";
    bakeStatic(this.detail.children.filter((c) => keepNames.has(c.name)), this.detailKeep);
    bakeStatic(this.detail.children.filter((c) => !keepNames.has(c.name)), this.detailExtra);
    this.scene.add(this.detailKeep, this.detailExtra);
  }

  // ================================================================ 棋子
  ensureTokens(state) {
    const key = state.players.map((p) => `${p.id}:${p.character}:${p.name}`).join("|");
    if (key === this.tokenKey) return;
    for (const tk of this.tokens.values()) this.scene.remove(tk.group);
    this.tokens.clear();
    if (this.performer) this.performer.clearPodium();
    this.tokenKey = key;
    for (const p of state.players) {
      const ci = p.character_info;
      const group = new THREE.Group();
      group.name = `token-${p.id}`;
      const ch = buildCharacter(p.character, ci.color, 0.86);
      group.add(ch);
      // 接觸陰影
      const shadow = new THREE.Mesh(geo("tokenShadow", () => new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2)),
        new THREE.MeshBasicMaterial({ map: T.blobShadowTexture(), transparent: true, depthWrite: false }));
      shadow.position.y = 0.006;
      shadow.renderOrder = 1;
      group.add(shadow);
      // 玩家代表色光圈
      const ring = new THREE.Mesh(geo("tokenRing", () => new THREE.RingGeometry(0.17, 0.215, 40).rotateX(-Math.PI / 2)),
        new THREE.MeshBasicMaterial({ color: ci.color, transparent: true, opacity: 0.9, depthWrite: false }));
      ring.position.y = 0.008;
      ring.renderOrder = 2;
      group.add(ring);
      // 順位徽章（永遠面向鏡頭）
      // V4.0：徽章固定螢幕大小（特寫時不會變得很大而擋住畫面）
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.seatBadgeTexture(p.id + 1, ci.color, p.name), depthTest: false, transparent: true, sizeAttenuation: false }));
      badge.scale.set(0.09, 0.034, 1);
      badge.position.y = 1.14;
      badge.renderOrder = 10;
      group.add(badge);
      // 目前玩家指示箭頭
      const arrow = new THREE.Mesh(geo("turnArrow", () => new THREE.ConeGeometry(0.08, 0.16, 4).rotateX(Math.PI)),
        new THREE.MeshStandardMaterial({ color: ci.color, emissive: ci.color, emissiveIntensity: 0.35, roughness: 0.5 }));
      arrow.position.y = 1.4;
      arrow.visible = false;
      group.add(arrow);
      this.scene.add(group);
      const rig = new CharacterRig(ch, p.id);
      rig.ambient = this.ambient;
      this.tokens.set(p.id, {
        id: p.id, group, ch, rig, shadow, ring, badge, arrow, podium: null, cloud: null, turnFirst: false,
        tile: null, pos: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(),
        t0: 0, dur: 0, moving: false, yaw: 0, targetYaw: 0, bounceT: -10, active: false, bankrupt: false,
      });
    }
  }

  /** 計算棋子在格子內的位置：站在格子遠側，避免遮住格子名稱 */
  slotPosition(tileIndex, slot, count) {
    const t = this.meta.board[tileIndex];
    const cx = (t.col - 4) * UNIT, cz = (t.row - 2) * UNIT;
    const far = new THREE.Vector2(-Math.sin(this.azimuth), -Math.cos(this.azimuth)); // 鏡頭前方在地面上的方向
    const right = new THREE.Vector2(Math.cos(this.azimuth), -Math.sin(this.azimuth));
    let along = 0, back = 0.2;
    if (count === 2) along = slot ? 0.2 : -0.2;
    else if (count === 3) { along = [-0.27, 0, 0.27][slot]; back = [0.22, 0.3, 0.22][slot]; }
    else if (count >= 4) { along = [-0.3, -0.1, 0.1, 0.3][slot]; back = [0.2, 0.31, 0.2, 0.31][slot]; }
    return new THREE.Vector3(cx + far.x * back + right.x * along, TILE_TOP, cz + far.y * back + right.y * along);
  }

  // ================================================================ 對外介面
  update(state, positions) {
    this.lastState = state;
    this.lastPositions = positions;
    this.dirty = true;
    this.ensureTokens(state);
    const animate = this.opts.shouldAnimate ? this.opts.shouldAnimate() : true;
    // 店家持有、加倍標記、標籤
    for (const tile of this.tiles) {
      const i = tile.data.index;
      const ownerId = state.owners[String(i)];
      const boost = state.boosts[String(i)] !== undefined;
      const owner = ownerId !== undefined ? state.players[ownerId] : null;
      const key = `${ownerId ?? ""}|${boost}|${owner ? owner.name : ""}`;
      if (key !== tile.key) {
        tile.key = key;
        T.drawTileLabel(tile.tex.userData.canvas, tile.data, {
          dir: tile.dir,
          ownerColor: owner ? owner.character_info.color : null,
          ownerName: owner ? owner.name : null,
          boost,
        });
        tile.tex.needsUpdate = true;
        const lm = tile.landmark;
        if (lm && lm.userData.flag) {
          lm.userData.flag.visible = !!owner;
          if (owner) lm.userData.flag.userData.flagMat.color.set(owner.character_info.color);
        }
        if (lm && lm.userData.signMat) lm.userData.signMat.userData.owned = !!owner;
        tile.mat.color.set(owner ? T.shade(owner.character_info.color, 0.08) : T.shade(T.TILE_COLORS[tile.data.type], 0.05));
      }
    }
    // V3.0：結算頒獎台（重新開始後收起）
    if (state.phase === "game_over" && state.results) {
      for (const p of state.players) {
        const tk = this.tokens.get(p.id);
        if (tk) tk.active = false;
      }
      const pk = `${state.id}:${state.version}:${this.azimuth.toFixed(2)}`;
      if (!this.inSequence && this.performer.podiumKey !== pk) {
        if (this.performer.podium && this.performer.podiumAz !== this.azimuth) this.performer.clearPodium();
        this.performer.setPodium(state, false);
        this.performer.podiumKey = pk;
      }
      return;
    }
    if (this.performer.podium && state.phase !== "animating") this.performer.clearPodium();
    if (state.phase !== "answer_question" && state.phase !== "animating" && this.performer.floatingCard && !this.inSequence) this.performer.returnCard(true);
    // 棋子位置
    const byTile = new Map();
    for (const p of state.players) {
      if (p.bankrupt) continue;
      const pos = positions[p.id];
      if (!byTile.has(pos)) byTile.set(pos, []);
      byTile.get(pos).push(p.id);
    }
    const now = nowSec();
    for (const p of state.players) {
      const tk = this.tokens.get(p.id);
      if (!tk) continue;
      tk.bankrupt = p.bankrupt;
      tk.group.visible = !p.bankrupt && !tk.introHidden && !this.attract;
      if (tk.podium) continue;
      tk.active = state.phase !== "game_over" && p.id === state.current && !p.bankrupt;
      if (p.bankrupt) continue;
      const pos = positions[p.id];
      const list = byTile.get(pos);
      const target = this.slotPosition(pos, list.indexOf(p.id), list.length);
      const prevTile = tk.tile;
      tk.tile = pos;
      if (prevTile === null) {
        tk.shown = null; // 直接放到位置，不要滑過去
        tk.pos.copy(target);
        tk.to.copy(target);
        tk.moving = false;
        continue;
      }
      if (target.distanceTo(tk.to) < 1e-4) continue;
      const n = this.meta.board.length;
      const step = (pos - prevTile + n) % n;
      if (animate && step === 1) {
        tk.from.copy(tk.pos);
        tk.to.copy(target);
        tk.t0 = now;
        tk.dur = 0.24;
        tk.moving = true;
        tk.targetYaw = Math.atan2(target.x - tk.pos.x, target.z - tk.pos.z);
        // 轉角：先轉身再前進
        const dyaw = Math.atan2(Math.sin(tk.targetYaw - tk.yaw), Math.cos(tk.targetYaw - tk.yaw));
        tk.turnFirst = Math.abs(dyaw) > 0.8;
      } else if (animate && prevTile === pos) {
        // 同格內換位置（有人加入或離開）
        tk.from.copy(tk.pos);
        tk.to.copy(target);
        tk.t0 = now;
        tk.dur = 0.2;
        tk.moving = true;
      } else {
        tk.pos.copy(target);
        tk.to.copy(target);
        tk.moving = false;
      }
    }
  }

  hop(playerId) {
    const tk = this.tokens.get(playerId);
    if (tk) tk.bounceT = nowSec();
    this.dirty = true;
  }

  /** cls: "landing"（落點光圈）或 "flash"（購買 / 加倍時格子發光） */
  highlight(index, cls = "landing", ms = 900) {
    const tile = this.tiles[index];
    if (!tile) return;
    const now = nowSec();
    if (cls === "flash") {
      this.highlights.push({ type: "flash", tile, t0: now, dur: ms / 1000 });
      return;
    }
    const ring = new THREE.Mesh(geo("hlRing", () => new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2)),
      new THREE.MeshBasicMaterial({ map: T.ringTexture(), color: "#f2cf7a", transparent: true, depthWrite: false, opacity: 0 }));
    ring.position.copy(tile.label.position);
    ring.position.y += 0.01;
    ring.renderOrder = 3;
    this.scene.add(ring);
    this.highlights.push({ type: "ring", mesh: ring, tile, t0: now, dur: ms / 1000 });
  }

  clearHighlights() {
    for (const h of this.highlights) this.endHighlight(h);
    this.highlights = [];
  }

  endHighlight(h) {
    if (h.type === "ring") {
      this.scene.remove(h.mesh);
      h.mesh.material.dispose();
    } else {
      h.tile.mat.emissive.set("#000000");
    }
  }

  // ================================================================ 鏡頭
  /**
   * 視角：tilt（斜俯視）/ chase（第三人稱跟隨：在目前玩家身後、約胸口高度平視前方）/ front（前方：在目前玩家前方面對角色）/
   * orbit（環繞：拖曳可自由旋轉、調整俯角）/ top（頂視角）
   */
  setView(view) {
    this.director.release();
    this.clearFaces(); // 換視角時取消店家正面鏡頭的臨時朝向與站位
    this.view = VIEWS.includes(view) ? view : "tilt";
    // V4.6 全景模式：整個棋盤與外圍街景一直留在畫面中，事件不切特寫鏡頭（動畫在原地播放）
    this.director.suppressed = this.view === "pano";
    this.pan.set(0, 0);
    this.zoom = 1;
    this.orbitYaw = this.view === "orbit" ? -0.5 : 0;
    this.orbitPitch = 34;
    this.chaseYaw = 0;
    this.chaseState = null;
    this.labelYaw = null;
    this.dirty = true;
  }

  zoomBy(f) {
    this.director.release();
    this.zoom = THREE.MathUtils.clamp(this.zoom * f, 0.4, 1.35);
  }

  resetCamera() {
    this.director.release();
    this.zoom = 1;
    this.pan.set(0, 0);
    this.orbitYaw = this.view === "orbit" ? -0.5 : 0;
    this.orbitPitch = 34;
    this.chaseYaw = 0;
  }

  /** 依視窗大小決定取景距離，讓整個棋盤留在畫面中 */
  fitDistance(pitch, az, aspect, street = false) {
    const pts = [];
    if (street) {
      // 全景：連同外圍店面 / 地標一起放進畫面
      const sx0 = BOARD_HX + 0.9, sz0 = BOARD_HZ + 0.9;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        pts.push(new THREE.Vector3(sx * sx0, 0.05, sz * sz0));
        pts.push(new THREE.Vector3(sx * (sx0 - 0.3), 1.2, sz * (sz0 - 0.3)));
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pts.push(new THREE.Vector3(sx * (BOARD_HX + 0.2), 0.25, sz * (BOARD_HZ + 0.2)));
      // 角色站在最遠側格子時頭頂徽章也要在畫面內
      pts.push(new THREE.Vector3(sx * (BOARD_HX - 0.5), 1.3, sz * (BOARD_HZ - 0.5)));
    }
    const cam = new THREE.PerspectiveCamera(40, aspect, 0.1, 200);
    const target = new THREE.Vector3(0, 0.3, 0);
    const place = (d) => {
      cam.position.set(target.x + d * Math.cos(pitch) * Math.sin(az), target.y + d * Math.sin(pitch), target.z + d * Math.cos(pitch) * Math.cos(az));
      cam.up.set(0, 1, 0);
      if (pitch > 80 * DEG) cam.up.set(-Math.sin(az), 0, -Math.cos(az));
      cam.lookAt(target);
      cam.updateMatrixWorld(true);
    };
    let center = 0;
    let d = 20;
    for (let iter = 0; iter < 2; iter++) {
      let lo = 3, hi = 80;
      for (let k = 0; k < 28; k++) {
        const mid = (lo + hi) / 2;
        place(mid);
        let ok = true;
        for (const p of pts) {
          const v = p.clone().project(cam);
          // 上方保留左上角工具列的空間（V5.0：加大，起點在左上角時棋子與名牌不再被工具列擋住）
          if (Math.abs(v.x) > 0.97 || v.y - center > (v.x < -0.35 ? 0.74 : 0.84) || v.y - center < -0.95) { ok = false; break; }
        }
        if (ok) hi = mid; else lo = mid;
      }
      d = hi;
      place(d);
      let minY = 1, maxY = -1;
      for (const p of pts) { const v = p.clone().project(cam); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); }
      center = (minY + maxY) / 2 + 0.055;
    }
    return { d, center };
  }

  targetCamera() {
    const w = Math.max(1, this.width), h = Math.max(1, this.height);
    const aspect = w / h;
    const az = aspect < 1.05 ? Math.PI / 2 : 0; // 直式 / 窄視窗：棋盤長邊改為上下方向
    const pano = this.view === "pano";
    const pitch = this.view === "top" ? 88 * DEG : pano ? 56 * DEG : 45 * DEG;
    const key = `${aspect.toFixed(3)}|${this.view === "top" ? "top" : pano ? "pano" : "tilt"}`;
    if (this.fitKey !== key) {
      this.fitKey = key;
      this.fit = this.fitDistance(pitch, az, aspect, pano);
    }
    return { az, pitch, d: this.fit.d * this.zoom, center: this.fit.center };
  }

  applyCamera(dt, snap = false) {
    const tc = this.targetCamera();
    if (tc.az !== this.azimuth) {
      this.azimuth = tc.az;
      this.applyAzimuth();
      snap = true;
    }
    // V4.0：移動時鏡頭稍微跟隨角色（自動切鏡開啟時）
    let px = this.pan.x, pz = this.pan.y, d = tc.d;
    const ftk = this.followId !== null && this.director.enabled && this.view !== "pano" ? this.tokens.get(this.followId) : null;
    if (ftk) {
      px += (ftk.pos.x - px) * 0.28;
      pz += (ftk.pos.z - pz) * 0.28;
      d *= 0.88;
    }
    if (!this.camState || snap) this.camState = { pitch: tc.pitch, d, px, pz };
    const k = 1 - Math.exp(-dt * (ftk ? 4 : 8));
    const cs = this.camState;
    cs.pitch += (tc.pitch - cs.pitch) * k;
    cs.d += (d - cs.d) * k;
    cs.px += (px - cs.px) * k;
    cs.pz += (pz - cs.pz) * k;
    const az = this.azimuth;
    const target = new THREE.Vector3(cs.px, 0.3, cs.pz);
    const def = this.defPose || (this.defPose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), up: new THREE.Vector3(), fov: 40, off: 0 });
    def.target.copy(target);
    def.pos.set(
      target.x + cs.d * Math.cos(cs.pitch) * Math.sin(az),
      target.y + cs.d * Math.sin(cs.pitch),
      target.z + cs.d * Math.cos(cs.pitch) * Math.cos(az),
    );
    def.up.set(0, 1, 0);
    if (cs.pitch > 80 * DEG) def.up.set(-Math.sin(az), 0, -Math.cos(az));
    def.fov = 40;
    def.off = tc.center;
    if (this.view === "orbit") this.orbitPose(def, cs);
    else if (isActorView(this.view)) this.chasePose(def, dt, snap, this.view === "front");
    // V4.8 主選單背景：夜晚街景，鏡頭繞著府城緩慢盤旋
    if (this.attract) {
      if (this.ambient) this.attractT += dt * 0.06;
      const a = this.attractT;
      const R = this.portrait ? 13.5 : 10.8;
      def.pos.set(Math.sin(a) * R, this.portrait ? 6.6 : 5.0, Math.cos(a) * R);
      def.target.set(Math.sin(a + 1.2) * 0.6, this.portrait ? 0.2 : 0.5, Math.cos(a + 1.2) * 0.6);
      // 寬螢幕時設定卡片在右側：把棋盤取景到畫面左半邊
      const shift = this.attractShift || 0;
      if (shift) def.target.add(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(shift));
      def.up.set(0, 1, 0);
      def.fov = this.portrait ? 52 : 44;
      def.off = 0;
    }
    // 事件鏡頭以「預設鏡頭的方向」為基準取景
    this.defYaw = Math.atan2(def.pos.x - def.target.x, def.pos.z - def.target.z);
    if (snap) this.director.snap({ keepShot: true });
    const pose = this.director.resolve(def);
    const cam = this.camera;
    cam.position.copy(pose.pos);
    cam.up.copy(pose.up);
    cam.lookAt(pose.target);
    if (Math.abs(cam.fov - pose.fov) > 0.01) { cam.fov = pose.fov; cam.updateProjectionMatrix(); }
    // 取景中心修正：把棋盤投影的上下中心移到畫面中央（事件鏡頭時逐漸取消）
    const offY = Math.round(-pose.off * this.height / 2);
    if (this.viewOffY !== offY || this.viewW !== this.width || this.viewH !== this.height) {
      this.viewOffY = offY; this.viewW = this.width; this.viewH = this.height;
      cam.setViewOffset(this.width, this.height, 0, offY, this.width, this.height);
    }
    this.camTarget = pose.target;
    this.camYaw = Math.atan2(pose.pos.x - pose.target.x, pose.pos.z - pose.target.z);
    // 跟隨 / 環繞視角：格子文字轉到最接近鏡頭的方向，維持可讀
    if (this.view === "orbit" || isActorView(this.view) || this.attract) this.setLabelYaw(Math.round(this.camYaw / (Math.PI / 2)) * (Math.PI / 2));
    else this.setLabelYaw(this.azimuth);
  }

  /** 環繞視角：以棋盤為中心，方位角與俯角由玩家拖曳決定 */
  orbitPose(def, cs) {
    const az = this.azimuth + this.orbitYaw;
    const p = this.orbitPitch * DEG;
    const d = this.fit.d * this.zoom * 0.95;
    const t = def.target.set(cs.px, 0.3, cs.pz);
    def.pos.set(t.x + d * Math.cos(p) * Math.sin(az), t.y + d * Math.sin(p), t.z + d * Math.cos(p) * Math.cos(az));
    def.up.set(0, 1, 0);
    def.off = 0;
  }

  /** 前進方向（世界座標單位向量） */
  forwardOf(tileIndex) {
    const a = travelDir(tileIndex, this.meta.board.length);
    return new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
  }

  /** 第三人稱跟隨視角：在角色身後偏右肩、約胸口到頭部高度，平視前方街道 */
  chasePose(def, dt, snap, front = false) {
    const s = this.lastState;
    const id = this.followId !== null ? this.followId : (s ? s.current : 0);
    const tk = this.tokens.get(id);
    if (!tk || tk.tile === null) return;
    const fwd = this.forwardOf(tk.tile).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.chaseYaw);
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const back = (this.portrait ? 2.2 : 1.75) * this.zoom; // 直式窄畫面稍微拉遠
    const p = tk.pos;
    let pos, target;
    if (front) {
      // V4.3 前方視角：鏡頭在角色前進方向的前方，回頭看角色正面（背景是走過來的街道）
      const ahead = (this.portrait ? 2.0 : 1.6) * this.zoom;
      pos = p.clone().addScaledVector(fwd, ahead).addScaledVector(right, -0.25);
      pos.y = p.y + 0.72 + (this.zoom - 1) * 0.6;
      target = p.clone().addScaledVector(fwd, -0.6).addScaledVector(right, 0.05);
      target.y = p.y + 0.48;
    } else {
      pos = p.clone().addScaledVector(fwd, -back).addScaledVector(right, 0.38);
      pos.y = p.y + 0.62 + (this.zoom - 1) * 0.6;
      target = p.clone().addScaledVector(fwd, 2.4).addScaledVector(right, 0.12);
      target.y = p.y + 0.42;
    }
    if (!this.chaseState || snap) this.chaseState = { pos: pos.clone(), target: target.clone() };
    const k = 1 - Math.exp(-dt * 3.5);
    this.chaseState.pos.lerp(pos, k);
    this.chaseState.target.lerp(target, k);
    // 鏡頭不靠近角色到穿模（走路轉角時鏡頭追不上也一樣）
    {
      const c = this.chaseState.pos;
      const minD = 1.0;
      let dx = c.x - p.x, dz = c.z - p.z;
      let d = Math.hypot(dx, dz);
      if (d < minD) {
        if (d < 1e-3) { const dir = front ? fwd : fwd.clone().negate(); dx = dir.x; dz = dir.z; d = 1; }
        c.x = p.x + (dx / d) * minD;
        c.z = p.z + (dz / d) * minD;
      }
    }
    def.pos.copy(this.chaseState.pos);
    def.target.copy(this.chaseState.target);
    def.up.set(0, 1, 0);
    def.fov = 52;
    def.off = 0;
    this.chaseId = id;
  }

  setLabelYaw(yaw) {
    if (this.labelYaw !== null && this.labelYaw !== undefined && Math.abs(this.labelYaw - yaw) < 1e-3) return;
    this.labelYaw = yaw;
    for (const tile of this.tiles) tile.label.rotation.set(0, yaw, 0);
  }

  /** 直式畫面時鏡頭轉 90°，標籤一起轉向玩家 */
  applyAzimuth() {
    const rot = this.azimuth;
    this.labelYaw = null;
    this.setLabelYaw(rot);
    const portrait = Math.abs(rot) > 0.1;
    if (this.stage) {
      this.stage.rotation.y = rot;
      this.stage.scale.set(portrait ? 0.8 : 1, 1, portrait ? 0.8 : 1);
    }
    for (const d of this.decks || []) {
      d.deck.rotation.y = rot;
      d.label.rotation.z = rot;
      d.label.position.set(d.x + (portrait ? 0.62 : 0), FLOOR_Y, portrait ? -0.05 : 0.62);
    }
    if (this.lastState) {
      const positions = {};
      this.lastState.players.forEach((p) => { positions[p.id] = p.position; });
      for (const tk of this.tokens.values()) tk.tile = null;
      this.update(this.lastState, this.lastPositions || positions);
    }
  }

  // ================================================================ 互動
  bindInput() {
    const el = this.renderer.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const pointers = new Map();
    let downAt = null;
    let dragged = false;
    let pinchDist = 0;
    const pick = (cx, cy) => {
      const rect = el.getBoundingClientRect();
      ndc.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const hit = ray.intersectObjects(this.pickables, false)[0];
      return hit ? hit.object.userData.tileIndex : null;
    };
    el.addEventListener("pointerdown", (e) => {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) { downAt = { x: e.clientX, y: e.clientY }; dragged = false; }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      }
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    el.addEventListener("pointermove", (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) {
        if (e.pointerType === "mouse") this.hover(pick(e.clientX, e.clientY), e);
        return;
      }
      const cur = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, cur);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDist > 0) this.zoomBy(pinchDist / dist);
        pinchDist = dist;
        dragged = true;
        return;
      }
      if (downAt && Math.hypot(cur.x - downAt.x, cur.y - downAt.y) > 6) dragged = true;
      if (dragged && (this.view === "orbit" || isActorView(this.view))) {
        // 環繞 / 跟隨視角：拖曳旋轉鏡頭
        this.director.release();
        const dx = cur.x - prev.x, dy = cur.y - prev.y;
        if (this.view === "orbit") {
          this.orbitYaw -= dx * 0.008;
          this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.25, 14, 80);
        } else {
          this.chaseYaw -= dx * 0.008;
        }
        this.tip.hidden = true;
        this.dirty = true;
        return;
      }
      if (dragged) {
        this.director.release();
        // 拖曳平移（以地面為基準）
        const scale = (this.camState ? this.camState.d : 20) / Math.max(200, this.height) * 0.75;
        const dx = (cur.x - prev.x) * scale, dy = (cur.y - prev.y) * scale;
        const az = this.azimuth;
        const rx = Math.cos(az), rz = -Math.sin(az);
        const fx = -Math.sin(az), fz = -Math.cos(az);
        this.pan.x = THREE.MathUtils.clamp(this.pan.x - dx * rx + dy * fx, -4.5, 4.5);
        this.pan.y = THREE.MathUtils.clamp(this.pan.y - dx * rz + dy * fz, -3, 3);
        this.tip.hidden = true;
      }
    });
    const up = (e) => {
      const had = pointers.has(e.pointerId);
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinchDist = 0;
      if (had && pointers.size === 0 && !dragged && e.type === "pointerup") {
        const i = pick(e.clientX, e.clientY);
        if (i !== null && i !== undefined && this.opts.onTileClick) this.opts.onTileClick(i);
      }
      if (pointers.size === 0) downAt = null;
    };
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", () => { this.tip.hidden = true; el.style.cursor = ""; });
    el.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.zoomBy(e.deltaY > 0 ? 1.08 : 1 / 1.08);
    }, { passive: false });
  }

  hover(index, e) {
    const el = this.renderer.domElement;
    if (index === null || index === undefined) {
      this.tip.hidden = true;
      el.style.cursor = "";
      return;
    }
    el.style.cursor = "pointer";
    const t = this.meta.board[index];
    const s = this.lastState;
    let text = `第 ${index} 格｜${t.name}`;
    if (t.type === "store") {
      text += `｜${T.TYPE_LABEL.store} $${t.price.toLocaleString("en-US")}`;
      const ownerId = s ? s.owners[String(index)] : undefined;
      if (ownerId !== undefined) text += `｜持有者 ${s.players[ownerId].name}，過路費 $${s.tolls[String(index)]}`;
      else text += "｜尚未售出";
    } else {
      text += `｜${T.TYPE_LABEL[t.type]}`;
    }
    this.tip.textContent = text;
    this.tip.hidden = false;
    const rect = this.container.getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const tw = this.tip.offsetWidth;
    this.tip.style.left = `${Math.min(Math.max(8, x + 14), rect.width - tw - 8)}px`;
    this.tip.style.top = `${Math.max(8, y - 40)}px`;
  }

  // ================================================================ 畫質
  setQuality(q) {
    this.quality = q === "low" ? "low" : "high";
    const low = this.quality === "low";
    this.renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    const size = low ? 1024 : 2048;
    if (this.key.shadow.mapSize.x !== size) {
      this.key.shadow.mapSize.set(size, size);
      if (this.key.shadow.map) { this.key.shadow.map.dispose(); this.key.shadow.map = null; }
    }
    this.renderer.shadowMap.type = low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    // 後景裝飾：低效能模式只保留近處盆栽與攤位
    this.detail.children.forEach((c) => {
      c.visible = !low || c.name === "plant" || c.name === "stall";
    });
    if (this.detailExtra) this.detailExtra.visible = !low;
    if (this.env) this.env.setLow(low);
    this.dirty = true;
    this.scene.traverse((o) => { if (o.material) { const m = Array.isArray(o.material) ? o.material : [o.material]; m.forEach((x) => { x.needsUpdate = true; }); } });
    if (this.width) this.resize();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyCamera(0, !this.camState);
    const ph = h * this.renderer.getPixelRatio();
    if (this.env) this.env.setParticleScale(ph, this.camera.fov);
    if (this.performer) this.performer.setParticleScale(ph, this.camera.fov);
    this.dirty = true;
  }

  // ================================================================ 每格更新
  loop() {
    if (this.disposed) return;
    requestAnimationFrame(this.loop);
    const now = nowSec();
    const rawDt = this.lastFrame ? now - this.lastFrame : 0;
    const dt = Math.min(0.1, rawDt);
    this.lastFrame = now;
    this.frame++;
    const shown = !document.hidden && this.container.getClientRects().length > 0 && this.width > 0;
    if (!shown) return;
    // 依需要重繪：棋子移動、光圈、鏡頭移動時全速；靜止時降低頻率（省電、低階裝置更順）
    const low = this.quality === "low";
    const pf = this.performer;
    const busy = this.dirty || this.attract || this.highlights.length > 0 || this.cameraMoving() || this.tweens.active || this.director.busy || this.followId !== null || isActorView(this.view) ||
      pf.sparkle.alive > 0 || pf.confetti.alive > 0 || pf.smoke.alive > 0 || this.env.steam.alive > 0 && !this.ambient ||
      [...this.tokens.values()].some((tk) => tk.moving || tk.scripted || tk.rig.action || now - tk.bounceT < 0.3 || Math.abs(Math.atan2(Math.sin(tk.targetYaw - tk.yaw), Math.cos(tk.targetYaw - tk.yaw))) > 0.01);
    const anyActive = [...this.tokens.values()].some((tk) => tk.active);
    // 偵測慢速裝置（例如沒有顯示卡加速）：平均每格超過 0.12 秒時，靜止畫面不再重繪
    if (rawDt > 0 && rawDt < 2) this.frameEma = this.frameEma ? this.frameEma * 0.85 + rawDt * 0.15 : rawDt;
    if (!this.slowDevice && this.frame > 20 && this.frameEma > 0.12) {
      this.slowDevice = true;
      if (this.quality === "high") {
        this.setQuality("low");
        if (this.opts.onAutoLowQuality) this.opts.onAutoLowQuality();
      }
    }
    // V3.0：待機與環境動畫持續播放（減少動態效果時只在需要時重繪）
    let interval = busy || this.ambient ? (low ? 1 / 30 : 0) : (anyActive ? (low ? 1 / 15 : 1 / 30) : 1 / 4);
    if (this.slowDevice && !busy) interval = this.ambient ? 0.25 : Infinity;
    this.accum = (this.accum || 0) + dt;
    if (this.accum + 1e-4 < interval) return;
    const step = Math.min(0.1, this.accum);
    this.accum = 0;
    this.dirty = false;
    this.applyCamera(step);
    this.tweens.step(now);
    this.env.update(step, now);
    this.performer.update(step, now);
    this.updateTokens(now, step);
    this.updateHighlights(now);
    this.renderer.render(this.scene, this.camera);
    this.renderCount = (this.renderCount || 0) + 1;
    // V4.0：FPS 顯示（每 0.5 秒更新）
    if (this.fpsEl) {
      this.fpsN = (this.fpsN || 0) + 1;
      if (!this.fpsT) this.fpsT = now;
      if (now - this.fpsT >= 0.5) {
        const calls = this.renderer.info.render.calls;
        this.fpsEl.textContent = `${Math.round(this.fpsN / (now - this.fpsT))} fps · ${calls} draw · ${this.quality === "low" ? "低" : "高"}畫質`;
        this.fpsN = 0;
        this.fpsT = now;
      }
    }
  }

  cameraMoving() {
    if (!this.camState) return true;
    const tc = this.targetCamera();
    const cs = this.camState;
    return Math.abs(cs.d - tc.d) > 0.01 || Math.abs(cs.pitch - tc.pitch) > 0.001 ||
      Math.abs(cs.px - this.pan.x) > 0.005 || Math.abs(cs.pz - this.pan.y) > 0.005;
  }

  updateTokens(now, dt) {
    const free = this.view === "orbit" || isActorView(this.view);
    const faceCam = free && this.camYaw !== undefined ? this.camYaw : this.azimuth;
    for (const tk of this.tokens.values()) {
      if (tk.bankrupt) continue;
      let y = 0;
      let walking = !!tk.scripted;
      if (tk.moving) {
        const t = Math.min(1, (now - tk.t0) / tk.dur);
        // 轉角時先轉身（前 35% 原地轉向），再跳到下一格
        const mt = tk.turnFirst ? Math.max(0, (t - 0.35) / 0.65) : t;
        const e = easeInOut(mt);
        tk.pos.lerpVectors(tk.from, tk.to, e);
        y = Math.sin(mt * Math.PI) * 0.2;
        walking = true;
        if (t >= 1) {
          tk.moving = false;
          tk.turnFirst = false;
          tk.pos.copy(tk.to);
          tk.bounceT = now;
          if (this.ambientOn() && !(this.opts.shouldAnimate && !this.opts.shouldAnimate())) sfxStep();
        }
      } else if (!tk.scripted && tk.faceYaw !== undefined && tk.faceYaw !== null && !tk.podium) {
        // 店家正面鏡頭：角色轉身面向鏡頭
        tk.targetYaw = tk.faceYaw;
      } else if (!tk.scripted) {
        tk.targetYaw = faceCam;
        // 跟隨視角：被跟隨的角色面向前進方向（看到角色背影與前方街道）
        if (isActorView(this.view) && tk.id === this.chaseId && tk.tile !== null && !tk.podium && !tk.rig.action) {
          const f = this.forwardOf(tk.tile);
          tk.targetYaw = Math.atan2(f.x, f.z);
        }
      }
      // 角色動畫（待機 / 走路 / 特殊動作）
      tk.rig.update(dt, now, { moving: walking });
      // 落地輕微彈跳
      const bt = now - tk.bounceT;
      let squash = 1;
      if (bt >= 0 && bt < 0.25) squash = 1 - Math.sin((bt / 0.25) * Math.PI) * 0.1;
      const lift = tk.rig.lift;
      // 正面鏡頭站位：平順走到招牌旁（結束後回到原本的位置）
      const base = tk.stageTarget && !tk.moving && !tk.scripted && !tk.podium ? tk.stageTarget : tk.pos;
      if (!tk.shown) tk.shown = tk.pos.clone();
      if (tk.moving || tk.scripted || tk.podium) tk.shown.copy(tk.pos);
      else tk.shown.lerp(base, 1 - Math.exp(-dt * 7));
      tk.group.position.set(tk.shown.x, tk.pos.y + y + lift, tk.shown.z);
      tk.ch.scale.set(tk.ch.userData.baseScale * (2 - squash), tk.ch.userData.baseScale * squash, tk.ch.userData.baseScale * (2 - squash));
      const air = y + lift;
      tk.shadow.position.y = -air + 0.006;
      tk.shadow.scale.setScalar(Math.max(0.4, 1 - air * 1.2));
      tk.ring.position.y = -air + 0.008;
      // 轉向：平順轉身
      let dy = tk.targetYaw - tk.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      tk.yaw += dy * (1 - Math.exp(-dt * (tk.turnFirst ? 18 : 12)));
      tk.ch.rotation.y = tk.yaw;
      // 目前玩家：光圈脈動 + 指示箭頭
      tk.arrow.visible = tk.active;
      if (tk.active) {
        tk.arrow.position.y = 1.42 - air + Math.sin(now * 3) * 0.04 + air;
        tk.arrow.rotation.y = now * 1.5;
        const s = 1 + Math.sin(now * 4) * 0.08;
        tk.ring.scale.set(s * 1.15, 1, s * 1.15);
        tk.ring.material.opacity = 0.95;
      } else {
        tk.ring.scale.set(1, 1, 1);
        tk.ring.material.opacity = 0.7;
      }
      tk.badge.material.opacity = tk.active ? 1 : 0.85;
      const bs = (tk.active ? 0.046 : 0.034) * this.badgeScale();
      tk.badge.scale.set(bs * 2.67, bs, 1);
    }
  }

  updateHighlights(now) {
    this.highlights = this.highlights.filter((h) => {
      const t = (now - h.t0) / h.dur;
      if (t >= 1) { this.endHighlight(h); return false; }
      if (h.type === "ring") {
        h.mesh.material.opacity = Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.95;
        const s = 0.85 + t * 0.25;
        h.mesh.scale.set(s, 1, s);
      } else {
        const v = (Math.sin(t * Math.PI * 4 - Math.PI / 2) + 1) / 2;
        h.tile.mat.emissive.set("#f2cf7a").multiplyScalar(v * 0.55);
      }
      return true;
    });
  }

  // ================================================================ V3.0：演出用的輔助介面
  ambientOn() { return this.ambient; }

  /** 徽章大小依視窗高度微調：小視窗稍大一點才看得清楚 */
  badgeScale() {
    const h = this.height || 600;
    return Math.min(1.5, Math.max(0.85, 560 / h));
  }

  get portrait() { return Math.abs(this.azimuth) > 0.1; }

  /** 開啟 / 關閉待機與環境動畫 */
  setAmbient(on) {
    this.ambient = !!on;
    this.env.setAmbient(this.ambient);
    for (const tk of this.tokens.values()) tk.rig.ambient = this.ambient;
    if (this.director) this.setAutoCam(this.autoCamPref);
    this.dirty = true;
  }

  setTimeMode(mode) { this.env.setMode(mode); this.dirty = true; }

  /** 世界座標 → 畫面座標（client px） */
  screenPos(v) {
    const p = v.clone().project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (p.x + 1) / 2 * rect.width, y: rect.top + (1 - p.y) / 2 * rect.height };
  }

  emitUi(evt) { if (this.opts.onUi) this.opts.onUi(evt); }

  setStageVisible(v) {
    this.stage.visible = v && !this.stageHidden;
    for (const d of this.decks) { d.deck.visible = v; d.label.visible = v; }
  }

  /** 播放一個伺服器事件的 3D 演出（回傳 Promise；跳過時立即完成） */
  perform(ev, ctx) {
    this.inSequence = true;
    this.dirty = true;
    return Promise.resolve(this.performer.perform(ev, ctx)).catch((e) => console.warn("perform", e));
  }

  /**
   * V4.8 主選單背景模式：把 3D 府城當成首頁背景（夜晚、燈籠點亮、鏡頭緩慢環繞、偶爾放煙火）。
   * 只影響畫面，不影響遊戲狀態；離開時恢復原本的時段設定與棋子。
   */
  setAttract(on) {
    on = !!on;
    if (on === !!this.attract) return;
    this.attract = on;
    this.director.shot = null;
    this.director.from = null;
    this.followId = null;
    if (on) {
      this.attractPrevTime = this.env.mode;
      this.env.setMode("dusk");
      if (this.attractT === undefined) this.attractT = 0.55;
      for (const tk of this.tokens.values()) tk.group.visible = false;
      this.performer.attractFwT = 1.2;
    } else {
      this.env.setMode(this.attractPrevTime || "auto");
      for (const tk of this.tokens.values()) tk.group.visible = !tk.bankrupt && !tk.introHidden;
      this.camState = null;
    }
    this.dirty = true;
  }

  /** 主選單：一次放好幾發煙火（進入府城時） */
  celebrate(n = 4) {
    for (let i = 0; i < n; i++) setTimeout(() => this.performer.firework(null, false, true), i * 260);
  }

  playGrandOpening(state) {
    return this.performer.grandOpening(state);
  }

  skipPerformances() {
    this.performer.skip();
    this.clearFaces();
    this.followId = null;
    this.director.snap({ keepShot: !!this.performer.podium });
    this.dirty = true;
  }

  endSequence(state) {
    this.inSequence = false;
    this.followId = null;
    this.performer.endSequence(state);
    this.syncCamera(state);
    this.dirty = true;
  }

  // ================================================================ V4.0：運鏡
  /** 事件結束後決定鏡頭：查看店家（購買決定）與作答時維持特寫，結算時對準頒獎台，其餘回到預設鏡頭 */
  syncCamera(state) {
    if (!state) return;
    if (state.phase === "game_over" && this.performer.podium) {
      if (!this.director.shot || this.director.shot.name !== "podium") this.performer.podiumShot(0.4);
      return;
    }
    const keep = { buy_decision: "arrive", answer_question: "card" }[state.phase];
    if (keep && this.director.shot && this.director.shot.name === keep) return;
    // 選擇購買時（例如跳過動畫或重新整理後）也要回到店家正面鏡頭
    if (state.phase === "buy_decision" && state.pending && this.director.enabled) {
      if (this.performer.shotFront(state.pending.tile, state.current, "arrive")) return;
    }
    this.clearFaces();
    this.director.release();
  }

  setFollow(id) { this.followId = id; this.dirty = true; }

  /** 讓角色面向指定方向（店家正面鏡頭用）；clearFaces() 恢復一般朝向 */
  setFace(id, yaw) {
    const tk = this.tokens.get(id);
    if (tk) tk.faceYaw = yaw;
    this.dirty = true;
  }

  /** 店家正面鏡頭時的站位（相對於格子中心，只影響畫面，不影響棋子所在格） */
  setStage(id, offset) {
    const tk = this.tokens.get(id);
    if (!tk) return;
    const t = this.meta.board[tk.tile ?? 0];
    tk.stageTarget = new THREE.Vector3(t.col - 4, TILE_TOP, t.row - 2).add(offset);
    this.dirty = true;
  }

  clearFaces() {
    for (const tk of this.tokens.values()) { tk.faceYaw = null; tk.stageTarget = null; }
    this.hideStageForShot(false);
  }

  /** 正面鏡頭期間暫時隱藏中央展示台；恢復時等鏡頭離開（約 0.5 秒）再顯示 */
  hideStageForShot(hide) {
    if (hide) {
      clearTimeout(this.stageTimer);
      this.stageTimer = null;
      this.stageHidden = true;
      this.stage.visible = false;
      return;
    }
    // V4.5：重複呼叫時不可取消已排定的恢復（否則中央操作台與骰子會一直消失）
    if (!this.stageHidden) {
      if (!this.stageTimer && !this.stage.visible && !this.performer.podium) this.stage.visible = true;
      return;
    }
    this.stageHidden = false;
    clearTimeout(this.stageTimer);
    this.stageTimer = setTimeout(() => {
      this.stageTimer = null;
      if (!this.stageHidden && !this.performer.podium) this.stage.visible = true;
      this.dirty = true;
    }, 520);
  }

  setAutoCam(on) {
    this.autoCamPref = !!on;
    this.director.enabled = !!on && this.ambient;
    if (!this.director.enabled) { this.director.release(); this.followId = null; }
    this.dirty = true;
  }

  /** 開場運鏡（約 3 秒）：街道遠景推進到棋盤 → 起點的角色依序打招呼 → 回到棋盤全景 */
  playOpening(state) {
    return this.performer.opening(state);
  }

  camInfo() {
    const cam = this.camera;
    return { ...this.director.info(), follow: this.followId, fov: Math.round(cam.fov * 10) / 10, pos: cam.position.toArray().map((v) => Math.round(v * 100) / 100) };
  }

  returnCard() { return this.performer.returnCard(); }

  dispose() {
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.renderer.dispose();
  }
}
