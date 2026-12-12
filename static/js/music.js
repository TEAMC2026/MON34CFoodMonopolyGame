// V4.6 背景音樂：Web Audio 即時合成（不使用音檔、不需要網路）
// 輕快的五聲音階（D 宮調）小曲，撥弦主旋律 + 低音 + 柔和和弦 + 木魚節奏，約 44 秒一輪循環。
// 與音效（sfx.js）使用不同的 AudioContext，所以「音效」與「背景音樂」可以各自開關。

const BPM = 88;
const EIGHTH = 60 / BPM / 2;
const LOOK_AHEAD = 0.6;   // 預先排程的秒數
const TICK_MS = 150;
const VOLUME = 0.42;

// 旋律：每小節 8 個八分音符，"音高:長度"（MIDI 音高，r = 休止）
const MELODY = [
  // A 段
  "69:2 71:1 69:1 66:2 64:2", "66:3 64:1 62:4", "64:2 66:1 69:1 71:2 69:2", "66:2 64:2 69:4",
  "74:2 71:1 69:1 71:2 74:2", "76:3 74:1 71:4", "69:2 71:2 69:1 66:1 64:2", "62:6 r:2",
  // B 段
  "71:2 74:2 76:2 74:2", "76:1 78:1 76:2 74:4", "74:2 71:1 69:1 66:2 69:2", "71:3 69:1 66:4",
  "64:2 66:2 69:2 71:2", "69:2 66:1 64:1 66:4", "64:2 66:1 64:1 62:2 64:2", "62:8",
].map((bar) => bar.split(" ").map((t) => { const [n, l] = t.split(":"); return { n: n === "r" ? null : Number(n), l: Number(l) }; }));

// 和弦（每小節一個；兩個字代表前後半小節）：根音 MIDI 與三和弦組成
const CH = { D: [50, [62, 66, 69]], Bm: [47, [59, 62, 66]], G: [43, [59, 62, 67]], A: [45, [61, 64, 69]] };
const CHORDS = [
  ["D"], ["Bm"], ["G"], ["A"], ["D"], ["Bm"], ["G", "A"], ["D"],
  ["G"], ["A"], ["D"], ["Bm"], ["G"], ["A"], ["G", "A"], ["D"],
];
const BAR_STEPS = 8;
const LOOP_STEPS = MELODY.length * BAR_STEPS;

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

let ctx = null, out = null, bus = null;
let enabled = true;
let playing = false;
let timer = null;
let nextTime = 0;
let step = 0;
let loopNo = 0;
let noiseBuf = null;

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
    out = ctx.createGain();
    out.gain.value = 0.0001;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(comp).connect(out).connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 0.25);
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

// ------------------------------------------------------------------ 樂器
function pluck(t, midi, dur, gain = 0.16) {
  const f = mtof(midi);
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(3200, t);
  lp.frequency.exponentialRampToValueAtTime(900, t + Math.min(1.2, dur));
  const o1 = ctx.createOscillator();
  o1.type = "triangle";
  o1.frequency.value = f;
  const o2 = ctx.createOscillator();
  o2.type = "sine";
  o2.frequency.value = f * 2;
  const g2 = ctx.createGain();
  g2.gain.value = 0.25;
  // 長音加一點顫音
  if (dur > EIGHTH * 2.5) {
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 5.2;
    lg.gain.value = f * 0.006;
    lfo.connect(lg).connect(o1.frequency);
    lfo.start(t + 0.15);
    lfo.stop(t + dur + 0.3);
  }
  const rel = Math.min(1.4, dur * 1.1 + 0.15);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(gain * 0.35, t + 0.18);
  g.gain.exponentialRampToValueAtTime(0.0001, t + rel);
  o1.connect(lp);
  o2.connect(g2).connect(lp);
  lp.connect(g).connect(bus);
  o1.start(t); o2.start(t);
  o1.stop(t + rel + 0.05); o2.stop(t + rel + 0.05);
}

function bass(t, midi, dur, gain = 0.15) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.value = mtof(midi);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function pad(t, notes, dur, gain = 0.028) {
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1100;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.5, dur * 0.3));
  g.gain.setValueAtTime(gain, t + dur * 0.75);
  g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.4);
  lp.connect(g).connect(bus);
  for (const n of notes) {
    for (const det of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = mtof(n);
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.5);
    }
  }
}

function woodblock(t, gain = 0.05, freq = 1250) {
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(freq * 0.7, t + 0.05);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + 0.1);
}

function shaker(t, gain = 0.018) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 6000;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
  src.connect(hp).connect(g).connect(bus);
  src.start(t);
  src.stop(t + 0.08);
}

// ------------------------------------------------------------------ 排程
function scheduleStep(s, t) {
  const bar = Math.floor(s / BAR_STEPS);
  const pos = s % BAR_STEPS;
  // 主旋律
  let acc = 0;
  for (const note of MELODY[bar]) {
    if (acc === pos && note.n !== null) {
      // 第二輪以後偶爾把長音提高八度，增加變化
      const up = loopNo % 2 === 1 && bar >= 8 && bar < 12 && note.l >= 4 ? 12 : 0;
      pluck(t, note.n + up, note.l * EIGHTH);
    }
    acc += note.l;
  }
  // 和弦與低音
  const chords = CHORDS[bar];
  const half = BAR_STEPS / chords.length;
  if (pos % half === 0) {
    const [root, triad] = CH[chords[pos / half]];
    pad(t, triad, half * EIGHTH);
    bass(t, root, EIGHTH * 1.8);
    if (half === 8) bass(t + EIGHTH * 4, root + 7, EIGHTH * 1.8, 0.11);
  }
  // 節奏：二、四拍木魚，反拍輕沙鈴（第一輪前兩小節安靜進場）
  if (!(loopNo === 0 && bar < 2)) {
    if (pos === 2 || pos === 6) woodblock(t);
    if (pos % 2 === 1) shaker(t);
    if (bar % 4 === 3 && pos === 7) woodblock(t, 0.035, 1650);
  }
}

function tick() {
  if (!ctx || !playing) return;
  while (nextTime < ctx.currentTime + LOOK_AHEAD) {
    scheduleStep(step, nextTime);
    nextTime += EIGHTH;
    step += 1;
    if (step >= LOOP_STEPS) { step = 0; loopNo += 1; }
  }
}

function fadeTo(v, sec) {
  if (!ctx) return;
  const t = ctx.currentTime;
  out.gain.cancelScheduledValues(t);
  out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t);
  out.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), t + sec);
}

function start() {
  if (!enabled || playing) return;
  if (!ensure()) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  playing = true;
  step = 0;
  loopNo = 0;
  nextTime = ctx.currentTime + 0.12;
  fadeTo(VOLUME, 1.5);
  tick();
  timer = setInterval(tick, TICK_MS);
}

function stop() {
  if (!playing) return;
  playing = false;
  clearInterval(timer);
  timer = null;
  fadeTo(0.0001, 0.5);
  setTimeout(() => { if (!playing && ctx) ctx.suspend().catch(() => {}); }, 600);
}

/** 使用者第一次點擊時呼叫（瀏覽器規定音訊須由使用者操作啟動） */
export function unlockMusic() {
  if (enabled && !playing) start();
  else if (enabled && ctx && ctx.state === "suspended" && !document.hidden) ctx.resume().catch(() => {});
}

/** 只設定偏好、不立即播放（等使用者第一次操作再開始） */
export function initMusic(on) { enabled = !!on; }

export function setMusicEnabled(on) {
  enabled = !!on;
  if (enabled) start(); else stop();
}

export function musicEnabled() { return enabled; }

/** 暫時降低背景音樂音量（開場、重要演出時），sec 秒後恢復；level 為 0～1 */
export function duckMusic(level = 0.35, sec = 3) {
  if (!ctx || !playing) return;
  fadeTo(VOLUME * level, 0.4);
  clearTimeout(duckMusic.t);
  duckMusic.t = setTimeout(() => { if (playing) fadeTo(VOLUME, 1.2); }, sec * 1000);
}
export function musicPlaying() { return playing && !!ctx && ctx.state === "running"; }

/** 測試用：目前狀態 */
export function musicInfo() {
  return { enabled, playing, state: ctx ? ctx.state : "none", step, loop: loopNo, gain: out ? Math.round(out.gain.value * 1000) / 1000 : 0 };
}

// 分頁切到背景時暫停，回來時繼續
document.addEventListener("visibilitychange", () => {
  if (!ctx || !playing) return;
  if (document.hidden) ctx.suspend().catch(() => {});
  else ctx.resume().then(() => { nextTime = Math.max(nextTime, ctx.currentTime + 0.05); }).catch(() => {});
});

/** 測試用：取得輸出節點（錄音檢查音量用） */
export function _musicOutput() { return ctx && out ? { ctx, out } : null; }
