// 靜態網格合併：把不會動的建築、地面、道具依材質合併，大幅降低 draw call
// （之後動畫階段要擺動的燈籠、布招牌、樹葉、屋主旗不合併）
import * as THREE from "three";
import { mergeGeometries } from "three/addons/BufferGeometryUtils.js";

export const ANIMATED_NAMES = new Set(["lantern", "banner", "foliage", "ownerFlag", "flagCloth"]);

function excluded(o, root, names) {
  let n = o;
  while (n && n !== root.parent) {
    if (names.has(n.name) || n.userData.dynamic) return true;
    if (!n.visible) return true;
    n = n.parent;
  }
  return false;
}

function normalize(geom, matrix) {
  let g = geom.clone();
  g.applyMatrix4(matrix);
  if (g.index) g = g.toNonIndexed();
  for (const name of Object.keys(g.attributes)) {
    if (!["position", "normal", "uv"].includes(name)) g.deleteAttribute(name);
  }
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.clearGroups();
  return g;
}

/**
 * 把 roots 底下的靜態 Mesh 依材質合併後加到 parent。
 * parent 必須是沒有位移 / 旋轉 / 縮放的群組（例如 scene 本身）。
 * 回傳合併後新增的 Mesh 數量。
 */
export function bakeStatic(roots, parent, { names = ANIMATED_NAMES } = {}) {
  const buckets = new Map();
  const removed = [];
  for (const root of roots) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSprite) return;
      if (Array.isArray(o.material) || !o.material || o.material.visible === false) return;
      if (excluded(o, root, names)) return;
      const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}|${o.renderOrder}`;
      if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, list: [] });
      buckets.get(key).list.push(normalize(o.geometry, o.matrixWorld));
      removed.push(o);
    });
  }
  for (const o of removed) o.parent.remove(o);
  let added = 0;
  for (const b of buckets.values()) {
    const merged = b.list.length === 1 ? b.list[0] : mergeGeometries(b.list, false);
    if (!merged) continue;
    b.list.forEach((g) => { if (g !== merged) g.dispose(); });
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, b.material);
    m.castShadow = b.cast;
    m.receiveShadow = b.receive;
    m.renderOrder = b.order;
    m.matrixAutoUpdate = false;
    m.name = "baked";
    parent.add(m);
    added++;
  }
  return added;
}

/** 為合併後的地標建立看不見的點擊範圍（保留點格子看詳情的功能） */
export function pickProxy(obj, tileIndex) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const m = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial({ visible: false }));
  m.position.copy(center);
  m.userData.tileIndex = tileIndex;
  m.userData.dynamic = true;
  m.name = "pickProxy";
  return m;
}

/**
 * 在群組內部依材質合併（保留群組本身，之後仍可整體旋轉 / 擺動）。
 * keep：不可合併的物件（例如角色各部位的樞紐、手上拿配件的爪子）；合併時不會跨越這些物件。
 */
export function bakeLocal(root, keep = new Set()) {
  root.updateMatrixWorld(true);
  const owners = new Map(); // owner group -> buckets
  const removed = [];
  root.traverse((o) => {
    if (!o.isMesh || o === root || keep.has(o) || o.children.length) return;
    if (Array.isArray(o.material) || o.userData.dynamic) return;
    let owner = o.parent;
    while (owner !== root && !keep.has(owner)) owner = owner.parent;
    if (owner.isMesh) return; // 掛在保留 Mesh 底下的配件不合併
    const inv = new THREE.Matrix4().copy(owner.matrixWorld).invert();
    const local = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    if (!owners.has(owner)) owners.set(owner, new Map());
    const buckets = owners.get(owner);
    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
    if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, receive: o.receiveShadow, list: [], count: 0 });
    const b = buckets.get(key);
    b.list.push({ o, g: normalize(o.geometry, local) });
  });
  for (const [owner, buckets] of owners) {
    for (const b of buckets.values()) {
      if (b.list.length < 2) { b.list.forEach((x) => x.g.dispose()); continue; }
      const merged = mergeGeometries(b.list.map((x) => x.g), false);
      b.list.forEach((x) => x.g.dispose());
      if (!merged) continue;
      b.list.forEach((x) => removed.push(x.o));
      const m = new THREE.Mesh(merged, b.material);
      m.castShadow = b.cast;
      m.receiveShadow = b.receive;
      m.name = "bakedPart";
      owner.add(m);
    }
  }
  for (const o of removed) o.parent.remove(o);
}
