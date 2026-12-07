// 角色頭像：有 3D 頭像時使用圖片，否則退回 emoji（不依賴 Three.js，2D 模式也能使用）
import { el } from "./util.js";

const portraits = new Map();

export function setPortrait(id, url) {
  if (url) portraits.set(id, url);
}

export function hasPortraits() {
  return portraits.size > 0;
}

/** 回傳角色頭像節點；ci 為 character_info（含 id、emoji、color） */
export function avatarNode(ci, cls = "avatar") {
  const url = portraits.get(ci.id);
  if (url) {
    return el("img", { class: `${cls} avatar-img`, src: url, alt: "", "aria-hidden": "true", draggable: "false" });
  }
  return el("span", { class: `${cls} emoji`, "aria-hidden": "true" }, ci.emoji);
}
