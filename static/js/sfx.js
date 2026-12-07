// V3.0 音效：Web Audio 即時合成（不使用音檔，也不需要網路）
// 骰子碰撞、銅錢叮噹、蓋章、翻卡、答對 / 答錯、歡呼、煙火
let ctx = null;
let master = null;
let enabled = true;

function ac() {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.35;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch (e) {
    return null;
  }
}

export function setSoundEnabled(on) {
  enabled = !!on;
  if (!enabled && ctx) { try { ctx.suspend(); } catch (e) { /* ignore */ } }
}
export function soundEnabled() { return enabled; }

function tone(freq, dur, { type = "sine", gain = 0.4, when = 0, slide = 0 } = {}) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + when;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur, { gain = 0.3, when = 0, freq = 1800, q = 1, type = "bandpass" } = {}) {
  const c = ac();
  if (!c) return;
  const t = c.currentTime + when;
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  dice() { // 清脆的碰撞聲
    [0, 0.09, 0.16, 0.21].forEach((w, i) => { noise(0.05, { when: w, freq: 2600 - i * 300, q: 6, gain: 0.5 - i * 0.08 }); tone(900 - i * 80, 0.05, { type: "triangle", when: w, gain: 0.12 }); });
  },
  step() { noise(0.04, { freq: 900, q: 2, gain: 0.12 }); },
  coin() { tone(1568, 0.18, { type: "triangle", gain: 0.22 }); tone(2093, 0.25, { type: "sine", when: 0.06, gain: 0.18 }); },
  coins(n = 3) { for (let i = 0; i < n; i++) { tone(1400 + Math.random() * 600, 0.15, { type: "triangle", when: i * 0.08, gain: 0.16 }); } },
  stamp() { tone(120, 0.18, { type: "sine", gain: 0.6, slide: -50 }); noise(0.08, { freq: 400, q: 1, gain: 0.35 }); },
  card() { noise(0.18, { freq: 3000, q: 0.7, gain: 0.22, type: "highpass" }); },
  good() { [523, 659, 784].forEach((f, i) => tone(f, 0.22, { type: "triangle", when: i * 0.08, gain: 0.25 })); },
  bad() { tone(392, 0.25, { type: "triangle", gain: 0.22, slide: -120 }); tone(311, 0.35, { type: "triangle", when: 0.18, gain: 0.2, slide: -80 }); },
  sign() { tone(880, 0.3, { type: "sine", gain: 0.12 }); tone(1320, 0.4, { type: "sine", when: 0.05, gain: 0.08 }); },
  fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.28, { type: "triangle", when: i * 0.12, gain: 0.25 })); },
  pop() { noise(0.12, { freq: 1200, q: 0.8, gain: 0.3 }); tone(600 + Math.random() * 500, 0.3, { type: "sine", when: 0.02, gain: 0.08, slide: 400 }); },
};
