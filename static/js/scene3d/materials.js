// 共用材質（同色同參數只建立一次）
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/RoundedBoxGeometry.js";

const matCache = new Map();

/** 霧面標準材質 */
export function mat(color, opts = {}) {
  const key = JSON.stringify([color, opts.roughness, opts.metalness, opts.map?.uuid, opts.emissive, opts.emissiveIntensity, opts.transparent, opts.opacity, opts.side, opts.bumpMap?.uuid, opts.flat]);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.85,
    metalness: opts.metalness ?? 0,
    map: opts.map || null,
    bumpMap: opts.bumpMap || null,
    bumpScale: opts.bumpScale ?? 1,
    emissive: opts.emissive || "#000000",
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    flatShading: !!opts.flat,
  });
  matCache.set(key, m);
  return m;
}

/** 金屬（銅錢、獎盃、裝飾） */
export function metal(color = "#c9a24b", roughness = 0.35, bumpMap = null) {
  const key = "metal" + color + roughness + (bumpMap ? bumpMap.uuid : "");
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness, bumpMap, bumpScale: 1.2 });
  matCache.set(key, m);
  return m;
}

const geoCache = new Map();
/** 帶倒角的方塊（呈現受光亮邊） */
export function rbox(w, h, d, r = 0.02, seg = 2) {
  const key = [w, h, d, r, seg].map((v) => +v.toFixed(4)).join(",");
  if (!geoCache.has(key)) geoCache.set(key, new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4)));
  return geoCache.get(key);
}

export function geo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

/** 建立 Mesh 並設定陰影 */
export function mesh(geometry, material, { cast = true, receive = true, name = null } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = cast;
  m.receiveShadow = receive;
  if (name) m.name = name;
  return m;
}

export function place(obj, x = 0, y = 0, z = 0, ry = 0) {
  obj.position.set(x, y, z);
  obj.rotation.y = ry;
  return obj;
}
