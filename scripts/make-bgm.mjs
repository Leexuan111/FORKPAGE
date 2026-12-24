// 岔页 FORKPAGE 演示视频背景音乐生成器（零外部素材 · 程序化合成 · 版权自有）。
// 风格：清新钢琴 Lo-fi —— 温暖七/九和弦、轻柔鼓刷、圆润贝斯、五声音阶动机、黑胶底噪与简易混响。
// 用法：node scripts/make-bgm.mjs [输出路径]
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT =
  process.argv[2] ||
  path.join(ROOT, "submission/.work/music/forkpage-lofi.wav");
mkdirSync(path.dirname(OUT), { recursive: true });

const SR = 44100;
const BPM = 76;
const BEAT = 60 / BPM;
const BAR = BEAT * 4;
const LOOPS = Number(process.env.BGM_LOOPS || 9);
const TAIL = 4.5;
const BARS_PER_LOOP = 8; // 与下方 CHORDS 数量一致（8 个和弦各一小节）
const DUR = BAR * BARS_PER_LOOP * LOOPS + TAIL;
const N = Math.floor(SR * DUR);
const L = new Float32Array(N);
const R = new Float32Array(N);

// 确定性随机，保证每次生成一致。
let seed = 20261224;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

const midiFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

function addStereo(startSec, lenSec, gen, pan = 0) {
  const start = Math.max(0, Math.floor(startSec * SR));
  const len = Math.min(N - start, Math.floor(lenSec * SR));
  if (len <= 0) return;
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  for (let i = 0; i < len; i++) {
    const s = gen(i / SR, i);
    if (s !== 0) {
      L[start + i] += s * gl;
      R[start + i] += s * gr;
    }
  }
}

// 柔和电钢琴/钢琴音色：基频 + 衰减谐波 + 轻微失谐合唱。
function pianoNote(startSec, midi, gain = 0.16, pan = 0, lenSec = BAR * 1.15) {
  const f = midiFreq(midi);
  addStereo(
    startSec,
    lenSec,
    (t) => {
      const atk = 1 - Math.exp(-t * 42);
      const body = Math.exp(-t * 2.7);
      const tone =
        Math.sin(2 * Math.PI * f * t) +
        0.34 * Math.exp(-t * 7) * Math.sin(2 * Math.PI * 2 * f * t) +
        0.15 * Math.exp(-t * 10) * Math.sin(2 * Math.PI * 3 * f * t) +
        0.06 * Math.exp(-t * 13) * Math.sin(2 * Math.PI * 4 * f * t);
      const chorus = 0.22 * Math.exp(-t * 2.1) * Math.sin(2 * Math.PI * f * 1.0035 * t);
      return gain * atk * body * (tone + chorus);
    },
    pan,
  );
}

function bassNote(startSec, midi, gain = 0.2) {
  const f = midiFreq(midi);
  addStereo(startSec, BEAT * 1.9, (t) => {
    const atk = 1 - Math.exp(-t * 60);
    const env = Math.exp(-t * 3.4);
    return gain * atk * env * (Math.sin(2 * Math.PI * f * t) + 0.18 * Math.sin(4 * Math.PI * f * t));
  }, 0);
}

function kick(startSec, gain = 0.5) {
  addStereo(startSec, 0.34, (t) => {
    const ph = 2 * Math.PI * (46 * t + (1 - Math.exp(-t * 28)) * 9.5 / 28);
    const body = Math.sin(ph) * Math.exp(-t * 9.5);
    const click = (rand() * 2 - 1) * Math.exp(-t * 160) * 0.12;
    return gain * (body + click);
  }, 0);
}

let noiseLP = 0;
function snare(startSec, gain = 0.1) {
  addStereo(startSec, 0.2, (t) => {
    const nz = rand() * 2 - 1;
    noiseLP += 0.35 * (nz - noiseLP);
    const env = Math.exp(-t * 24);
    const tone = Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 30) * 0.5;
    return gain * env * (noiseLP * 0.9 + tone);
  }, 0.05);
}

function hat(startSec, open = false, gain = 0.055, pan = 0.18) {
  addStereo(startSec, open ? 0.16 : 0.045, (t) => {
    const nz = rand() * 2 - 1;
    const hp = nz - noiseLP;
    noiseLP += 0.55 * (nz - noiseLP);
    return gain * hp * Math.exp(-t * (open ? 26 : 95));
  }, pan);
}

// 和弦进行：Cmaj9 - Am9 - Fmaj9 - G6/9 - Em7 - Dm9 - Fmaj7 - Gsus
const CHORDS = [
  [60, 64, 67, 71, 74],
  [57, 60, 64, 71],
  [53, 57, 60, 67],
  [55, 59, 62, 64, 69],
  [52, 55, 59, 62],
  [50, 53, 57, 64],
  [53, 57, 60, 64],
  [55, 60, 62, 67],
];
const ROOTS = [36, 33, 29, 31, 28, 26, 29, 31];

// 五声音阶动机：[小节, 拍, MIDI, 时值(拍)]
const MOTIF = [
  [0, 0.5, 76, 1.4], [0, 2.5, 79, 1.0],
  [1, 0.0, 81, 2.0], [1, 2.5, 79, 1.0],
  [2, 0.0, 76, 1.4], [2, 2.0, 74, 2.0],
  [3, 1.0, 72, 2.4],
  [4, 0.5, 74, 1.0], [4, 2.0, 76, 1.4],
  [5, 0.0, 79, 2.0], [5, 2.5, 76, 1.0],
  [6, 0.0, 74, 1.4], [6, 2.0, 72, 2.0],
  [7, 1.0, 67, 2.8],
];

function renderLoop(loopIdx) {
  const t0 = loopIdx * BAR * CHORDS.length;
  const full = loopIdx >= 1 && loopIdx <= LOOPS - 2;
  const light = loopIdx === LOOPS - 1;

  for (let b = 0; b < CHORDS.length; b++) {
    const bt = t0 + b * BAR;
    const chord = CHORDS[b];
    // 钢琴和弦：分解+柱式结合，逐音稍微错开（lo-fi 松弛感）。
    chord.forEach((m, k) => {
      const strum = k * 0.018 + (rand() - 0.5) * 0.012;
      const pan = -0.32 + (k / Math.max(1, chord.length - 1)) * 0.64;
      pianoNote(bt + strum, m, 0.115 + (k === 0 ? 0.03 : 0), pan, BAR * 1.12);
    });
    // 第二拍轻柔点缀（高八度和弦音）。
    if (full || light) {
      pianoNote(bt + BEAT * 2.0 + 0.02, chord[chord.length - 1] + 12, 0.055, 0.28, BEAT * 1.6);
    }
    // 贝斯。
    if (full || light) {
      bassNote(bt, ROOTS[b], 0.22);
      bassNote(bt + BEAT * 2.5, ROOTS[b], 0.15);
    }
    // 鼓组。
    if (full) {
      kick(bt, 0.5);
      kick(bt + BEAT * 2.5, 0.34);
      if (b === 3 || b === 7) kick(bt + BEAT * 3.5, 0.26);
      snare(bt + BEAT, 0.085);
      snare(bt + BEAT * 3, 0.09);
      for (let s = 0; s < 8; s++) {
        const swing = s % 2 === 1 ? BEAT * 0.12 : 0;
        hat(bt + (s * BEAT) / 2 + swing, s === 7 && b % 2 === 1, 0.05, s % 2 ? 0.22 : -0.12);
      }
    } else if (light) {
      kick(bt, 0.34);
      for (let s = 0; s < 8; s += 2) hat(bt + (s * BEAT) / 2, false, 0.035, 0.15);
    }
  }

  // 主旋律（含回声）；最后一轮降低八度，作为尾奏。
  if (full || loopIdx === LOOPS - 1) {
    const oct = loopIdx === LOOPS - 1 ? -12 : 0;
    const g = loopIdx === LOOPS - 1 ? 0.11 : 0.13;
    for (const [bar, beat, m, db] of MOTIF) {
      const t = t0 + bar * BAR + beat * BEAT;
      const dur = db * BEAT * 1.25;
      pianoNote(t, m + oct, g, 0.12, dur);
      if (full) {
        pianoNote(t + BEAT * 0.5, m + oct, g * 0.28, -0.25, dur * 0.9);
        pianoNote(t + BEAT * 1.0, m + oct, g * 0.12, 0.3, dur * 0.8);
      }
    }
  }
}

for (let i = 0; i < LOOPS; i++) renderLoop(i);

// 黑胶底噪床 + 偶发爆豆声。
let lp = 0;
for (let i = 0; i < N; i++) {
  const nz = rand() * 2 - 1;
  lp += 0.02 * (nz - lp);
  const bed = lp * 0.012;
  L[i] += bed;
  R[i] += bed * 0.92;
}
for (let p = 0; p < 150; p++) {
  const s = Math.floor(rand() * N);
  const amp = 0.012 + rand() * 0.03;
  const len = 2 + Math.floor(rand() * 5);
  for (let i = 0; i < len && s + i < N; i++) {
    const v = (rand() * 2 - 1) * amp * (1 - i / len);
    L[s + i] += v;
    R[s + i] += v * 0.8;
  }
}

// 简易立体声混响（每组梳状滤波独立延迟，再做轻度低通）。
function combWet(buf, delaySec, fb) {
  const d = Math.floor(delaySec * SR);
  const out = new Float32Array(N);
  let lp2 = 0;
  for (let i = 0; i < N; i++) {
    const src = buf[i] + (i >= d ? out[i - d] * fb : 0);
    out[i] = src;
    lp2 += 0.25 * (src - lp2);
    out[i] = lp2;
  }
  return out;
}
const wetL = new Float32Array(N);
const wetR = new Float32Array(N);
for (const [dl, dr, fb] of [
  [0.137, 0.151, 0.3],
  [0.223, 0.241, 0.26],
  [0.331, 0.359, 0.22],
]) {
  const a = combWet(L, dl, fb);
  const b = combWet(R, dr, fb);
  for (let i = 0; i < N; i++) {
    wetL[i] += a[i];
    wetR[i] += b[i];
  }
}

// 总线：混响 + 软削波 + 淡入淡出 + 峰值归一。
let peak = 0;
const FADE_IN = 2.0;
const FADE_OUT = 4.0;
for (let i = 0; i < N; i++) {
  const t = i / SR;
  let l = L[i] + wetL[i] * 0.16;
  let r = R[i] + wetR[i] * 0.16;
  l = Math.tanh(l * 1.15);
  r = Math.tanh(r * 1.15);
  let fade = 1;
  if (t < FADE_IN) fade = t / FADE_IN;
  if (t > DUR - FADE_OUT) fade = Math.min(fade, (DUR - t) / FADE_OUT);
  fade = Math.max(0, fade);
  // 等功率淡变平滑。
  const ff = fade * fade * (3 - 2 * fade);
  l *= ff;
  r *= ff;
  L[i] = l;
  R[i] = r;
  peak = Math.max(peak, Math.abs(l), Math.abs(r));
}
const norm = 0.89 / Math.max(peak, 1e-6);

// 写 16-bit 立体声 WAV。
const dataBytes = N * 4;
const buf = Buffer.alloc(44 + dataBytes);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + dataBytes, 4);
buf.write("WAVE", 8);
buf.write("fmt ", 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24);
buf.writeUInt32LE(SR * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(dataBytes, 40);
let off = 44;
for (let i = 0; i < N; i++) {
  const l = Math.max(-1, Math.min(1, L[i] * norm));
  const r = Math.max(-1, Math.min(1, R[i] * norm));
  buf.writeInt16LE(Math.round(l * 32767), off);
  buf.writeInt16LE(Math.round(r * 32767), off + 2);
  off += 4;
}
writeFileSync(OUT, buf);
console.log(
  JSON.stringify(
    {
      out: OUT,
      durationSec: Math.round(DUR * 10) / 10,
      loops: LOOPS,
      bpm: BPM,
      bytes: buf.length,
      peakBeforeNorm: Math.round(peak * 1000) / 1000,
    },
    null,
    2,
  ),
);
