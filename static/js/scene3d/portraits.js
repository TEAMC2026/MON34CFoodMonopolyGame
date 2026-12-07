// 用同一套 3D 角色模型產生 2D 頭像（玩家面板、角色選擇、回合提示使用）
import * as THREE from "three";
import { buildCharacter } from "./characters.js";

const portraits = new Map();

/** 一次產生所有角色頭像；WebGL 不可用時回傳 false（介面會改用 emoji） */
export function generatePortraits(characters, size = 192) {
  let renderer;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    renderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch (e) {
    return false;
  }
  try {
    renderer.setSize(size, size, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight("#fff6e8", "#8a8f9c", 1.6));
    const key = new THREE.DirectionalLight("#fff1dc", 2.4);
    key.position.set(-2, 3, 3);
    scene.add(key);
    const rim = new THREE.DirectionalLight("#d8e4ff", 1.2);
    rim.position.set(2, 2, -3);
    scene.add(rim);
    const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
    for (const ch of characters) {
      const model = buildCharacter(ch.id, ch.color, 1);
      model.rotation.y = -0.35;
      scene.add(model);
      // 取景：頭部與上半身
      cam.position.set(0.32, 0.82, 1.38);
      cam.lookAt(0, 0.71, 0);
      renderer.render(scene, cam);
      portraits.set(ch.id, renderer.domElement.toDataURL("image/png"));
      scene.remove(model);
    }
    return true;
  } catch (e) {
    console.warn("portrait generation failed", e);
    return false;
  } finally {
    renderer.dispose();
    try { renderer.forceContextLoss(); } catch (e) { /* ignore */ }
  }
}

export function getPortrait(id) {
  return portraits.get(id) || null;
}
