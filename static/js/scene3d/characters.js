// 原創森林小動物美食探險家（程序化建模）
// 頭大、身小、四肢短；白襯衫 + 背心 + 格紋裙 / 短褲 + 小皮鞋 + 探險帽 + 斜背包 + 美食徽章
import * as THREE from "three";
import { mat, metal, rbox, geo, mesh } from "./materials.js";
import * as T from "./textures.js";
import { bakeLocal } from "./batching.js";

const V3 = THREE.Vector3;

// 各角色外觀設定（顏色採低飽和；代表色來自 game/characters.py）
export const SPECIES = {
  rabbit: { fur: "#efe5d5", muzzle: "#fbf5ec", nose: "#d4958c", inner: "#e7b9b0", ears: "rabbit", tail: "puff", bottom: "skirt", accessory: "map", eye: "#2b211c" },
  squirrel: { fur: "#b9875a", muzzle: "#f0dfc4", nose: "#5a3a2a", inner: "#e2c3a0", ears: "tuft", tail: "bushy", tailTip: "#e9d2b0", bottom: "shorts", accessory: "acorn", eye: "#2b211c" },
  bear: { fur: "#b58c68", muzzle: "#ead6bb", nose: "#4a3326", inner: "#d9b896", ears: "round", tail: "puff", bottom: "shorts", accessory: "none", eye: "#2b211c" },
  fox: { fur: "#cf9058", muzzle: "#f7efe3", nose: "#3b2e25", inner: "#f3e2cf", ears: "fox", tail: "bushy", tailTip: "#f7efe3", bottom: "shorts", accessory: "telescope", eye: "#2b211c" },
  cat: { fur: "#d8d4cc", muzzle: "#f7f3ec", nose: "#d4958c", inner: "#ebc4bb", ears: "cat", tail: "thin", bottom: "skirt", accessory: "badge", eye: "#2f3b2f" },
};

function furMaterial(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.92,
    sheen: 1,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.5),
    bumpMap: T.noiseTexture("fur", 3, 70),
    bumpScale: 0.6,
  });
}

function eyeMaterial(color) {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05 });
}

const sphere = (r, ws = 24, hs = 18) => geo(`sph${r}-${ws}`, () => new THREE.SphereGeometry(r, ws, hs));

function lathe(key, pts, seg = 28) {
  return geo(key, () => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg));
}

/** 沿曲線排列球體，做出蓬鬆尾巴 */
function fluffyTail(points, radii, furMat, tipMat, tipFrom = 0.78) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new V3(...p)));
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const r = radii(t);
    const m = mesh(sphere(1, 16, 12), t >= tipFrom && tipMat ? tipMat : furMat);
    m.scale.setScalar(r);
    m.position.copy(curve.getPoint(t));
    g.add(m);
  }
  return g;
}

/**
 * 建立角色。回傳 THREE.Group，userData.parts 提供各部位（之後的動畫階段使用）。
 * @param {string} id 角色 id（rabbit / squirrel / bear / fox / cat）
 * @param {string} color 玩家代表色
 * @param {number} height 目標高度（單位：遊戲格）
 */
export function buildCharacter(id, color, height = 0.8) {
  const sp = SPECIES[id] || SPECIES.bear;
  const root = new THREE.Group();
  root.name = `character-${id}`;
  const fur = furMaterial(sp.fur);
  const muzzleM = furMaterial(sp.muzzle);
  const innerM = mat(sp.inner, { roughness: 0.8 });
  const shirt = mat("#f4efe6", { roughness: 0.85, bumpMap: T.noiseTexture("cloth", 6, 25), bumpScale: 0.3 });
  const vestColor = T.shade(color, -0.12);
  const vest = mat(vestColor, { roughness: 0.9, bumpMap: T.noiseTexture("cloth", 6, 25), bumpScale: 0.4 });
  const plaid = mat("#ffffff", { roughness: 0.9, map: T.plaidTexture(T.shade(color, -0.02), id) });
  const leather = mat("#5a3d2c", { roughness: 0.75 });
  const khaki = mat("#d9c7a2", { roughness: 0.9 });
  const parts = {};

  // ---------- 下半身（髖部為樞紐） ----------
  const hips = new THREE.Group();
  hips.name = "hips";
  root.add(hips);

  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.name = s < 0 ? "legL" : "legR";
    leg.position.set(s * 0.075, 0.2, 0);
    const thigh = mesh(geo("leg", () => new THREE.CylinderGeometry(0.048, 0.045, 0.13, 12)), fur);
    thigh.position.y = -0.07;
    const sock = mesh(geo("sock", () => new THREE.CylinderGeometry(0.047, 0.047, 0.05, 12)), shirt);
    sock.position.y = -0.14;
    const shoe = mesh(rbox(0.1, 0.06, 0.14, 0.028, 3), leather);
    shoe.position.set(0, -0.17, 0.02);
    const sole = mesh(rbox(0.105, 0.015, 0.145, 0.006), mat("#3b2e25"));
    sole.position.set(0, -0.197, 0.02);
    leg.add(thigh, sock, shoe, sole);
    hips.add(leg);
    parts[leg.name] = leg;
  }

  // ---------- 身體 ----------
  const body = new THREE.Group();
  body.name = "body";
  hips.add(body);
  parts.body = body;

  if (sp.bottom === "skirt") {
    const skirt = mesh(geo("skirt", () => new THREE.CylinderGeometry(0.15, 0.215, 0.13, 24, 1, true)), plaid);
    skirt.material = plaid.clone();
    skirt.material.side = THREE.DoubleSide;
    skirt.position.y = 0.235;
    body.add(skirt);
  } else {
    const band = mesh(geo("shortsBand", () => new THREE.CylinderGeometry(0.155, 0.168, 0.07, 24)), plaid);
    band.position.y = 0.265;
    body.add(band);
    for (const s of [-1, 1]) {
      const legTube = mesh(geo("shortsLeg", () => new THREE.CylinderGeometry(0.07, 0.074, 0.08, 16)), plaid);
      legTube.position.set(s * 0.078, 0.205, 0);
      body.add(legTube);
    }
  }
  // 背心（主體）
  const torsoGeo = lathe("torso", [[0, 0.27], [0.15, 0.27], [0.172, 0.33], [0.17, 0.4], [0.15, 0.47], [0.1, 0.52], [0, 0.53]]);
  const torso = mesh(torsoGeo, vest, { name: "torso" });
  body.add(torso);
  // 襯衫衣領與釦子
  for (const s of [-1, 1]) {
    const collar = mesh(rbox(0.07, 0.012, 0.06, 0.005), shirt);
    collar.position.set(s * 0.04, 0.505, 0.105);
    collar.rotation.set(-0.55, s * 0.5, s * 0.35);
    body.add(collar);
  }
  const shirtV = mesh(geo("shirtV", () => new THREE.CircleGeometry(0.05, 3)), shirt, { cast: false });
  shirtV.position.set(0, 0.47, 0.152);
  shirtV.rotation.set(-0.35, 0, -Math.PI / 2);
  shirtV.scale.set(1, 0.8, 1);
  body.add(shirtV);
  // 領結
  const bowM = mat(id === "bear" || id === "cat" ? "#a65a4b" : "#4a5a68", { roughness: 0.7 });
  for (const s of [-1, 1]) {
    const w = mesh(geo("bow", () => new THREE.ConeGeometry(0.03, 0.05, 4).rotateZ(Math.PI / 2)), bowM);
    w.position.set(s * 0.025, 0.505, 0.14);
    w.rotation.z = s > 0 ? Math.PI : 0;
    body.add(w);
  }
  const knot = mesh(sphere(0.014, 10, 8), bowM);
  knot.position.set(0, 0.505, 0.145);
  body.add(knot);
  // 釦子
  for (let i = 0; i < 2; i++) {
    const b = mesh(sphere(0.009, 8, 6), metal("#c9a24b", 0.4));
    b.position.set(0, 0.42 - i * 0.06, 0.165 - i * 0.004);
    body.add(b);
  }
  // 美食徽章
  const badge = mesh(geo("badge", () => new THREE.CylinderGeometry(0.028, 0.028, 0.01, 20).rotateX(Math.PI / 2)), metal("#cfa24a", 0.35));
  badge.position.set(0.085, 0.43, 0.15);
  badge.rotation.y = 0.45;
  const badgeDot = mesh(geo("badgeDot", () => new THREE.CylinderGeometry(0.014, 0.014, 0.012, 14).rotateX(Math.PI / 2)), mat("#a65a4b"));
  badgeDot.position.set(0.088, 0.43, 0.155);
  badgeDot.rotation.y = 0.45;
  body.add(badge, badgeDot);
  parts.badge = badge;

  // 斜背包 + 背帶
  const strap = mesh(geo("strap", () => new THREE.TorusGeometry(0.2, 0.011, 6, 40)), leather);
  strap.position.set(0, 0.39, 0);
  strap.rotation.set(0, 0, 0.75);
  strap.scale.set(1, 1, 0.92);
  body.add(strap);
  const bag = new THREE.Group();
  bag.name = "bag";
  const bagBody = mesh(rbox(0.13, 0.11, 0.06, 0.02, 3), mat("#8a5f42", { roughness: 0.8 }));
  const flap = mesh(rbox(0.135, 0.06, 0.065, 0.02, 3), leather);
  flap.position.set(0, 0.03, 0.003);
  const buckle = mesh(rbox(0.025, 0.02, 0.01, 0.004), metal("#c9a24b", 0.4));
  buckle.position.set(0, 0.008, 0.037);
  bag.add(bagBody, flap, buckle);
  bag.position.set(0.17, 0.27, 0.05);
  bag.rotation.y = 0.9;
  body.add(bag);
  parts.bag = bag;

  // ---------- 手臂（肩膀為樞紐） ----------
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.name = s < 0 ? "armL" : "armR";
    arm.position.set(s * 0.155, 0.475, 0);
    arm.rotation.z = s * 0.32;
    const sleeve = mesh(geo("sleeve", () => new THREE.CapsuleGeometry(0.046, 0.08, 4, 12)), shirt);
    sleeve.position.y = -0.07;
    const cuff = mesh(geo("cuff", () => new THREE.CylinderGeometry(0.049, 0.049, 0.02, 12)), shirt);
    cuff.position.y = -0.13;
    const paw = mesh(sphere(0.05, 16, 12), fur);
    paw.position.y = -0.17;
    arm.add(sleeve, cuff, paw);
    body.add(arm);
    parts[arm.name] = arm;
    parts[arm.name + "Paw"] = paw;
  }

  // ---------- 頭部（脖子為樞紐） ----------
  const head = new THREE.Group();
  head.name = "head";
  head.position.set(0, 0.52, 0);
  body.add(head);
  parts.head = head;
  const skull = mesh(sphere(0.25, 36, 28), fur, { name: "skull" });
  skull.position.y = 0.23;
  skull.scale.set(1.06, 0.95, 1);
  head.add(skull);
  // 口鼻
  const muzzle = mesh(sphere(0.1, 24, 18), muzzleM);
  const fox = id === "fox";
  muzzle.position.set(0, 0.165, fox ? 0.2 : 0.19);
  muzzle.scale.set(fox ? 1.1 : 1.25, fox ? 0.75 : 0.82, fox ? 1.05 : 0.85);
  head.add(muzzle);
  const nose = mesh(sphere(0.026, 14, 10), mat(sp.nose, { roughness: 0.35 }));
  nose.position.set(0, 0.2, fox ? 0.31 : 0.275);
  nose.scale.set(1.25, 0.85, 0.9);
  head.add(nose);
  // 嘴巴
  const mouthM = mat("#5a3d2c", { roughness: 0.6 });
  for (const s of [-1, 1]) {
    const m = mesh(geo("mouth", () => new THREE.TorusGeometry(0.018, 0.005, 6, 12, Math.PI)), mouthM, { cast: false });
    m.position.set(s * 0.017, 0.163, fox ? 0.293 : 0.268);
    m.rotation.set(0.25, 0, Math.PI);
    head.add(m);
  }
  // 眼睛（帶微弱反光的亮面材質）
  const eyeM = eyeMaterial(sp.eye);
  const hl = mat("#ffffff", { roughness: 0.2, emissive: "#ffffff", emissiveIntensity: 0.6 });
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.name = s < 0 ? "eyeL" : "eyeR";
    eye.position.set(s * 0.095, 0.255, 0.205);
    const ball = mesh(sphere(0.047, 20, 16), eyeM);
    ball.scale.set(0.9, 1.05, 0.6);
    const shine = mesh(sphere(0.012, 8, 6), hl, { cast: false });
    shine.position.set(s * -0.01 + 0.012, 0.017, 0.022);
    const shine2 = mesh(sphere(0.006, 6, 4), hl, { cast: false });
    shine2.position.set(-0.01, -0.012, 0.023);
    eye.add(ball, shine, shine2);
    head.add(eye);
    parts[eye.name] = eye;
  }
  // 腮紅
  const blush = mat("#e3a196", { roughness: 0.9, transparent: true, opacity: 0.55 });
  for (const s of [-1, 1]) {
    const c = mesh(geo("blush", () => new THREE.CircleGeometry(0.036, 16)), blush, { cast: false });
    c.position.set(s * 0.165, 0.175, 0.178);
    c.rotation.y = s * 0.75;
    head.add(c);
  }
  // 貓咪鬍鬚
  if (id === "cat" || id === "fox") {
    const wm = mat("#8c8478", { roughness: 0.6 });
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
      const w = mesh(geo("whisker", () => new THREE.CylinderGeometry(0.0025, 0.0025, 0.12, 4).rotateZ(Math.PI / 2)), wm, { cast: false });
      w.position.set(s * 0.13, 0.17 - i * 0.025, 0.215);
      w.rotation.set(0, -s * 0.35, s * (i ? -0.12 : 0.12));
      head.add(w);
    }
  }

  // 耳朵
  const ears = new THREE.Group();
  ears.name = "ears";
  head.add(ears);
  parts.ears = ears;
  const earPairs = [];
  for (const s of [-1, 1]) {
    const ear = new THREE.Group();
    ear.name = s < 0 ? "earL" : "earR";
    switch (sp.ears) {
      case "rabbit": {
        ear.position.set(s * 0.1, 0.42, -0.03);
        ear.rotation.set(-0.12, 0, -s * 0.16);
        const outer = mesh(geo("rEar", () => new THREE.CapsuleGeometry(0.052, 0.22, 6, 14)), fur);
        outer.scale.set(1, 1, 0.5);
        outer.position.y = 0.14;
        const inner = mesh(geo("rEarIn", () => new THREE.CapsuleGeometry(0.03, 0.18, 4, 10)), innerM);
        inner.scale.set(1, 1, 0.3);
        inner.position.set(0, 0.14, 0.016);
        ear.add(outer, inner);
        if (s > 0) ear.rotation.x = -0.35; // 一隻耳朵微微向後折，增加表情
        break;
      }
      case "round": {
        ear.position.set(s * 0.18, 0.39, -0.02);
        const outer = mesh(sphere(0.075, 18, 14), fur);
        outer.scale.set(1, 1, 0.55);
        const inner = mesh(sphere(0.045, 14, 10), innerM);
        inner.scale.set(1, 1, 0.3);
        inner.position.z = 0.025;
        ear.add(outer, inner);
        break;
      }
      case "fox":
      case "cat":
      case "tuft": {
        const big = sp.ears === "fox";
        ear.position.set(s * (big ? 0.15 : 0.15), big ? 0.4 : 0.39, -0.01);
        ear.rotation.z = -s * (big ? 0.32 : 0.28);
        const h = big ? 0.17 : 0.12;
        const outer = mesh(geo(`cone${h}`, () => new THREE.ConeGeometry(big ? 0.08 : 0.065, h, 14)), fur);
        outer.scale.set(1, 1, 0.5);
        outer.position.y = h / 2;
        const inner = mesh(geo(`coneIn${h}`, () => new THREE.ConeGeometry(big ? 0.05 : 0.04, h * 0.7, 10)), innerM);
        inner.scale.set(1, 1, 0.3);
        inner.position.set(0, h * 0.4, 0.018);
        ear.add(outer, inner);
        if (big) {
          const tip = mesh(geo("foxTip", () => new THREE.ConeGeometry(0.03, 0.05, 10)), mat("#4a3326"));
          tip.scale.set(1, 1, 0.55);
          tip.position.y = h - 0.02;
          ear.add(tip);
        }
        if (sp.ears === "tuft") {
          const tuft = mesh(geo("tuft", () => new THREE.ConeGeometry(0.018, 0.07, 6)), fur);
          tuft.position.y = h + 0.02;
          ear.add(tuft);
        }
        break;
      }
      default: break;
    }
    ears.add(ear);
    earPairs.push(ear);
    parts[ear.name] = ear;
  }

  // 探險帽（帽帶使用玩家代表色）
  const hat = new THREE.Group();
  hat.name = "hat";
  const dome = mesh(geo("hatDome", () => new THREE.SphereGeometry(0.13, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), khaki);
  dome.scale.set(1, 0.85, 1.05);
  const brim = mesh(geo("hatBrim", () => new THREE.CylinderGeometry(0.19, 0.2, 0.014, 32)), khaki);
  const band = mesh(geo("hatBand", () => new THREE.CylinderGeometry(0.133, 0.133, 0.03, 28, 1, true)), mat(color, { roughness: 0.8, side: THREE.DoubleSide }));
  band.position.y = 0.017;
  const knob = mesh(sphere(0.016, 10, 8), khaki);
  knob.position.y = 0.112;
  hat.add(dome, brim, band, knob);
  hat.position.set(0, 0.445, -0.01);
  hat.rotation.x = -0.14;
  if (sp.ears === "rabbit") { hat.position.set(0, 0.45, 0.05); hat.rotation.x = 0.12; hat.scale.setScalar(0.85); }
  head.add(hat);
  parts.hat = hat;

  // 尾巴
  const tail = new THREE.Group();
  tail.name = "tail";
  tail.position.set(0, 0.26, -0.16);
  body.add(tail);
  parts.tail = tail;
  if (sp.tail === "puff") {
    const p = mesh(sphere(id === "rabbit" ? 0.07 : 0.05, 16, 12), id === "rabbit" ? muzzleM : fur);
    p.position.z = -0.02;
    tail.add(p);
  } else if (sp.tail === "bushy") {
    const tipM = furMaterial(sp.tailTip);
    const isSq = id === "squirrel";
    const pts = isSq
      ? [[0, 0, 0], [0, 0.1, -0.12], [0, 0.32, -0.2], [0, 0.55, -0.16], [0, 0.66, -0.04], [0, 0.6, 0.04]]
      : [[0, 0, 0], [0.04, 0.02, -0.12], [0.12, 0.08, -0.22], [0.2, 0.18, -0.26], [0.26, 0.3, -0.24]];
    const radius = isSq ? (t) => 0.06 + Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.07 : (t) => 0.04 + Math.sin(t * Math.PI * 0.9) * 0.07;
    tail.add(fluffyTail(pts, radius, fur, tipM, isSq ? 0.86 : 0.75));
  } else if (sp.tail === "thin") {
    const curve = new THREE.CatmullRomCurve3([new V3(0, 0, 0), new V3(0.05, 0.05, -0.12), new V3(0.08, 0.22, -0.18), new V3(0.05, 0.36, -0.14), new V3(0.0, 0.4, -0.08)]);
    const t = mesh(new THREE.TubeGeometry(curve, 24, 0.022, 8), fur);
    const tipBall = mesh(sphere(0.024, 10, 8), fur);
    tipBall.position.set(0, 0.4, -0.08);
    tail.add(t, tipBall);
  }

  // 冒險配件
  const handR = parts.armRPaw;
  const handL = parts.armLPaw;
  if (sp.accessory === "map") {
    const scroll = new THREE.Group();
    const roll = mesh(geo("mapRoll", () => new THREE.CylinderGeometry(0.025, 0.025, 0.14, 12)), mat("#e9d9b6", { roughness: 0.95 }));
    const tie = mesh(geo("mapTie", () => new THREE.TorusGeometry(0.026, 0.005, 6, 14).rotateX(Math.PI / 2)), mat("#a65a4b"));
    scroll.add(roll, tie);
    scroll.position.set(0.0, -0.02, 0.05);
    scroll.rotation.set(0.3, 0, 1.2);
    handR.add(scroll);
    parts.prop = scroll;
  } else if (sp.accessory === "telescope") {
    const tel = new THREE.Group();
    const t1 = mesh(geo("tel1", () => new THREE.CylinderGeometry(0.022, 0.026, 0.12, 12)), metal("#b8893e", 0.35));
    const t2 = mesh(geo("tel2", () => new THREE.CylinderGeometry(0.017, 0.02, 0.08, 12)), mat("#5a3d2c"));
    t2.position.y = 0.09;
    tel.add(t1, t2);
    tel.position.set(0, -0.01, 0.05);
    tel.rotation.set(1.1, 0, -0.3);
    handL.add(tel);
    parts.prop = tel;
  } else if (sp.accessory === "acorn") {
    const acorn = new THREE.Group();
    const nut = mesh(sphere(0.035, 12, 10), mat("#a8764a", { roughness: 0.5 }));
    nut.scale.y = 1.2;
    const cap = mesh(geo("acornCap", () => new THREE.SphereGeometry(0.038, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), mat("#6b4c34"));
    cap.position.y = 0.02;
    acorn.add(nut, cap);
    acorn.position.set(0, -0.02, 0.05);
    handR.add(acorn);
    parts.prop = acorn;
  } else if (sp.accessory === "badge") {
    // 貓咪多一枚大徽章
    const b2 = mesh(geo("badge2", () => new THREE.CylinderGeometry(0.034, 0.034, 0.012, 6).rotateX(Math.PI / 2)), metal("#c9a24b", 0.3));
    b2.position.set(-0.085, 0.43, 0.15);
    b2.rotation.y = -0.45;
    body.add(b2);
  }

  // 縮放到目標高度（以帽頂約 1.08 為基準，兔耳可以略高）
  const k = height / 1.08;
  root.scale.setScalar(k);
  // 各部位內部依材質合併，減少繪製次數；部位樞紐保留給動畫階段使用
  bakeLocal(root, new Set(Object.values(parts)));
  root.userData.parts = parts;
  root.userData.species = id;
  root.userData.height = height;
  root.userData.baseScale = k;
  return root;
}
