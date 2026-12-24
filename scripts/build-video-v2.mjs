// 岔页 FORKPAGE 演示视频 V3 后期合成器（沿用 v2 帧/报告目录）。
//
// 输入（由 scripts/make-video-v2.mjs 产出）：
//   submission/.work/frames-v2/f_*.jpg
//   submission/.work/assets-report-v2.json   （scenes[].frame 为场景起始帧号）
//   submission/.work/cards/{intro,outro}.html 与脚本内联生成的 feat-*.html
//   submission/.work/music/forkpage-lofi.wav（可选；缺失则输出静音轨）
//
// 产出（可用 V3_OUT 覆盖）：
//   submission/FORKPAGE-演示视频-v3.mp4
//
// V3 效果：1920x1080；16:10 录屏以模糊放大衬底 + 前景完整静态构图（去除 zoompan 推拉抖动）；
//       每个功能演示前插入一张宣传片风格「功能介绍卡」；场景间 xfade 交叉淡化；
//       片头/片尾为原生 1080P 静态卡片；Lo-fi 背景音乐淡入淡出并响度归一。
//
// 体积迭代环境变量：
//   V3_CRF=27        最终编码 CRF（越大越小，默认 27）
//   V3_ABR=96k       AAC 码率（默认 96k）
//   V3_SCALE_W=1600  最终等比缩放到该宽度（默认不缩放，输出 1920x1080）
//   REUSE_SEG=1      复用 segments-v2 已有片段，只重跑 xfade 与最终编码
//   V3_OUT=相对路径   覆盖输出文件
//
// 用法：node scripts/build-video-v2.mjs
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUB = path.join(ROOT, "submission");
const WORK = path.join(SUB, ".work");
const FRAMES = path.join(WORK, "frames-v2");
const CARDS = path.join(WORK, "cards");
const SEG = path.join(WORK, "segments-v2");
const REPORT = path.join(WORK, "assets-report-v2.json");
const MUSIC = path.join(WORK, "music", "forkpage-lofi.wav");
const OUT = process.env.V3_OUT
  ? path.resolve(ROOT, process.env.V3_OUT)
  : path.join(SUB, "FORKPAGE-演示视频-v3.mp4");
// 最终成片编码参数（V3 目标 <50MB，可用环境变量在不重渲染片段的情况下迭代）。
const FINAL_CRF = Number(process.env.V3_CRF || 27);
const FINAL_ABR = process.env.V3_ABR || "96k";
const FINAL_SCALE_W = Number(process.env.V3_SCALE_W || 0);
// 每张功能介绍卡的停留秒数（插卡净增 = CARD_DUR - XFADE）。
const FEATURE_CARD_DUR = Number(process.env.V3_CARD_DUR || 2.2);
const FFMPEG_FALLBACK = path.join(
  ROOT,
  "node_modules",
  "@ffmpeg-installer",
  "win32-x64",
  "ffmpeg.exe",
);
let FF = FFMPEG_FALLBACK;
try {
  // 优先使用 ffmpeg-static（现代版本，含 xfade 等滤镜）；--no-save 安装，不写入 package.json。
  const require = createRequire(import.meta.url);
  const staticFf = require("ffmpeg-static");
  if (staticFf && existsSync(staticFf)) FF = staticFf;
} catch {
  /* 未安装 ffmpeg-static 时回退到 @ffmpeg-installer 自带二进制 */
}
// 合成依赖 xfade 交叉淡化（FFmpeg 4.3+）；@ffmpeg-installer 的 2018 旧构建不含该滤镜。
const ffFilters =
  spawnSync(FF, ["-hide_banner", "-filters"], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 32,
  }).stdout || "";
if (!/\sxfade\s/.test(ffFilters)) {
  throw new Error(
    "当前 ffmpeg 不支持 xfade 滤镜，请先执行：npm install --no-save --no-package-lock ffmpeg-static@5.3.0",
  );
}
const CHROME =
  process.env.CHROME_BIN ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

const W = 1920;
const H = 1080;
const XFADE = 0.5; // 秒

function run(args, label) {
  const r = spawnSync(FF, args, { encoding: "utf8", maxBuffer: 1024 * 1024 * 64 });
  if (r.status !== 0) {
    console.error(`[ffmpeg FAIL] ${label}`);
    console.error((r.stderr || "").split("\n").slice(-25).join("\n"));
    throw new Error("ffmpeg failed: " + label);
  }
  return r;
}

function renderCardPng(name) {
  const html = path.join(CARDS, name + ".html");
  const png = path.join(CARDS, name + ".png");
  if (existsSync(png)) rmSync(png, { force: true });
  const r = spawnSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--user-data-dir=${path.join(WORK, "chrome-cards-build")}`,
      `--window-size=${W},${H}`,
      `--screenshot=${png}`,
      "file:///" + html.replace(/\\/g, "/"),
    ],
    { encoding: "utf8", timeout: 60000 },
  );
  if (!existsSync(png)) {
    console.error(r.stdout, r.stderr);
    throw new Error("卡片截图失败: " + name);
  }
  return png;
}

// 把一段连续帧渲染为统一参数的 1080P 片段（V3：静态构图，不做任何推拉，避免录屏抖动）。
function renderFrameSegment(index, startFrame, count, fps, dur) {
  const out = path.join(SEG, `seg_${String(index).padStart(2, "0")}.mp4`);
  // 含 split/overlay 的多输入滤镜图必须使用 -filter_complex，不能用简单 -vf。
  const fc = [
    "[0:v]fps=30,split=2[bg][fg]",
    `[bg]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},gblur=sigma=26,eq=brightness=-0.12:saturation=0.85[bgb]`,
    `[fg]scale=-2:${H}:flags=lanczos[fgs]`,
    `[bgb][fgs]overlay=(W-w)/2:(H-h)/2,format=yuv420p,setsar=1[vout]`,
  ].join(";");
  run(
    [
      "-y",
      "-framerate",
      String(fps),
      "-start_number",
      String(startFrame),
      "-i",
      path.join(FRAMES, "f_%05d.jpg"),
      "-frames:v",
      String(Math.round(count * (30 / fps))),
      "-filter_complex",
      fc,
      "-map",
      "[vout]",
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "30",
      out,
    ],
    "frame-seg-" + index,
  );
  return out;
}

// 静态卡片（片头/片尾/功能介绍卡）渲染为静止片段（V3：去除 zoompan 推拉）。
function renderCardSegment(index, png, dur) {
  const out = path.join(SEG, `seg_${String(index).padStart(2, "0")}.mp4`);
  const vf = "format=yuv420p,setsar=1";
  run(
    [
      "-y",
      "-loop",
      "1",
      "-framerate",
      "30",
      "-t",
      String(dur),
      "-i",
      png,
      "-vf",
      vf,
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "20",
      "-pix_fmt",
      "yuv420p",
      "-r",
      "30",
      out,
    ],
    "card-seg-" + index,
  );
  return out;
}

function probeDuration(file) {
  // @ffmpeg-installer/win32-x64 只附带 ffmpeg.exe（无 ffprobe），
  // 直接解析 `ffmpeg -i <file>` 输出中的 Duration 行。
  const r = spawnSync(FF, ["-hide_banner", "-i", file], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 16,
  });
  const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(r.stderr || "");
  if (!m) return 0;
  const d = Number(m[1]) * 3600 + Number(m[2]) * 60 + parseFloat(m[3]);
  return Number.isFinite(d) ? d : 0;
}

/* ----------------- V3 功能介绍卡（米色纸感 + 衬线大标题 + 硬阴影） ----------------- */
// 每张卡插在 before 指定的录屏场景之前；img 位于 submission/screenshots/。
const FEATURE_CARDS = [
  {
    before: "03-bookshelf", key: "feat-bookshelf", no: "01",
    title: "我的书架", desc: "四本内置书 · 309 个预制节点",
    points: ["程序化封面，支持管理模式", "JSON 备份与恢复"], img: "03-bookshelf.png",
  },
  {
    before: "04-settings", key: "feat-settings", no: "02",
    title: "API 设置", desc: "OpenAI / Anthropic 双协议",
    points: ["经济模式 + 廉价解析模型", "Token 上限与本机用量看板"], img: "04-settings-usage.png",
  },
  {
    before: "05-editor", key: "feat-editor", no: "03",
    title: "剧本编辑器", desc: "三栏搭建 · 实时校验",
    points: ["节点、选项与数值变化", "保存即成零 API 可玩剧本"], img: "05-editor.png",
  },
  {
    before: "07-ending-gallery", key: "feat-gallery", no: "04",
    title: "结局图鉴", desc: "陨落结局 · 结局分享卡",
    points: ["致命分支导向不同陨落", "收集进度一目了然"], img: "08-gallery.png",
  },
  {
    before: "09-graph", key: "feat-graph", no: "05",
    title: "分支图谱", desc: "你走过的真实分叉树",
    points: ["SVG 绘制，节点浮卡摘要", "一键跳回任意节点"], img: "11-graph.png",
  },
  {
    before: "10-search", key: "feat-search", no: "06",
    title: "全文搜索", desc: "章节 / 节点 / 选项检索",
    points: ["中文关键词高亮", "点击命中直接跳回现场"], img: "13-search.png",
  },
  {
    before: "11-celadon", key: "feat-theme", no: "07",
    title: "双配色主题", desc: "经典绯红 × 青瓷书灯",
    points: ["色板与主视觉同步切换", "选择持久化，防首帧闪烁"], img: "14-celadon-home.png",
  },
  {
    before: "12-tianming", key: "feat-tianming", no: "08",
    title: "长篇烘焙", desc: "81 万字《请活到天明时分》",
    points: ["7 篇预制主线 · 11 个角色", "5 项数值，全程零 Token"], img: "15-tianming.png",
  },
  {
    before: "13-theater", key: "feat-theater", no: "09", badge: "NEW",
    title: "自动剧场", desc: "像看互动电影一样看故事",
    points: ["打字机逐字呈现剧情", "慢 / 标准 / 快三档自动播放"], img: "18-theater.png",
  },
  {
    before: "14-timeline", key: "feat-timeline", no: "10",
    title: "时间线视图", desc: "篇章分组 · 完整足迹",
    points: ["按篇章与自定义行动记录", "任意分支都能回溯改命"], img: "20-timeline.png",
  },
  {
    before: "15-achievements", key: "feat-achievements", no: "11", badge: "NEW",
    title: "成就报告", desc: "九枚分支徽章",
    points: ["藏书 / 节点 / 结局全统计", "一键下载 PNG 阅读报告卡"], img: "22-achievements.png",
  },
];

function featureTitleSize(title) {
  // 中文/全角字符按 1 个字宽，拉丁/数字/空格按约 0.56 计。
  const weight = [...title].reduce(
    (n, ch) => n + (/[^\x00-\xff]/.test(ch) ? 1 : 0.56),
    0,
  );
  if (weight <= 3.2) return 132;
  if (weight <= 4.3) return 116;
  if (weight <= 5.4) return 100;
  return 86;
}

function featureCardHtml(card, index, total) {
  const fontSize = featureTitleSize(card.title);
  const points = card.points
    .map((p) => `        <div class="pt"><span class="tick"></span><span>${p}</span></div>`)
    .join("\n");
  const badge = card.badge ? `<span class="newbadge">${card.badge}</span>` : "";
  const noLabel = `${card.no} / ${String(total).padStart(2, "0")}`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  html,body { width:1920px; height:1080px; overflow:hidden; }
  body{
    font-family:"Microsoft YaHei","PingFang SC",sans-serif;
    background:#f5eedd; color:#1c1714; position:relative;
  }
  .paper{ position:absolute; inset:0;
    background:
      radial-gradient(1100px 700px at 80% 16%, rgba(216,40,63,.08), transparent 60%),
      radial-gradient(900px 700px at 6% 94%, rgba(28,23,20,.06), transparent 60%),
      repeating-linear-gradient(0deg, rgba(28,23,20,.018) 0 2px, transparent 2px 6px);
  }
  .stage{ position:relative; z-index:2; display:flex; height:100%; padding:78px 96px 118px; gap:58px; }
  .left{ flex:1; min-width:0; display:flex; flex-direction:column; justify-content:center; }
  .kicker{
    display:inline-flex; align-items:center; gap:14px; align-self:flex-start;
    border:2.5px solid #1c1714; border-radius:999px; padding:11px 24px;
    font-size:23px; font-weight:700; letter-spacing:3px; background:rgba(255,255,255,.55);
    box-shadow:5px 5px 0 rgba(28,23,20,.9);
  }
  .kicker .dot{ width:14px; height:14px; border-radius:50%; background:#d8283f; box-shadow:0 0 0 5px rgba(216,40,63,.18); }
  .newbadge{
    background:#d8283f; color:#fff7e8; border:2.5px solid #1c1714; border-radius:9px;
    padding:3px 13px 5px; font-size:19px; font-weight:900; letter-spacing:2px;
    box-shadow:3px 3px 0 rgba(28,23,20,.9); transform:rotate(-3deg); margin-left:2px;
  }
  h2{
    font-family:"Noto Serif SC","Source Han Serif SC","STSong","SimSun",serif;
    font-size:${fontSize}px; line-height:1.08; font-weight:900; letter-spacing:8px;
    margin:30px 0 0; color:#1c1714; white-space:nowrap;
  }
  .desc{
    position:relative; align-self:flex-start; font-size:37px; font-weight:900; letter-spacing:2px;
    margin-top:30px; padding:5px 20px 9px; white-space:nowrap;
  }
  .desc .mark{
    position:absolute; left:0; right:0; bottom:7px; height:18px; background:#f2c14e; opacity:.8;
    z-index:-1; border-radius:4px; transform:skewX(-8deg);
  }
  .points{ margin-top:36px; display:flex; flex-direction:column; gap:19px; }
  .pt{ display:flex; align-items:center; gap:17px; font-size:27px; font-weight:700; color:#3d362f; letter-spacing:1px; }
  .tick{
    position:relative; width:34px; height:34px; flex:0 0 34px; border:2.5px solid #1c1714;
    border-radius:9px; background:#d8283f; box-shadow:3px 3px 0 rgba(28,23,20,.85);
  }
  .tick:after{
    content:""; position:absolute; left:9px; top:3px; width:8px; height:15px;
    border:solid #fff7e8; border-width:0 4px 4px 0; transform:rotate(42deg);
  }
  .right{ flex:0 0 820px; position:relative; display:flex; align-items:center; justify-content:center; }
  .shotwrap{ position:relative; width:820px; }
  .shot{
    position:relative; width:820px; border:3px solid #1c1714; border-radius:20px; overflow:hidden;
    background:#fff; box-shadow:14px 16px 0 rgba(28,23,20,.9); transform:rotate(1.5deg);
  }
  .shot img{ display:block; width:100%; }
  .seal{
    position:absolute; left:-32px; top:-32px; z-index:6; width:98px; height:98px;
    display:flex; align-items:center; justify-content:center;
    background:#d8283f; color:#fff7e8; border:3px solid #1c1714; border-radius:16px;
    font-family:"Noto Serif SC","Source Han Serif SC","STSong","SimSun",serif;
    font-size:46px; font-weight:900; box-shadow:8px 8px 0 rgba(28,23,20,.9); transform:rotate(-8deg);
  }
  .ruler{
    position:absolute; left:96px; right:96px; bottom:56px; height:10px; z-index:3;
    background:repeating-linear-gradient(90deg,#1c1714 0 3px, transparent 3px 48px);
    opacity:.55; border-radius:4px;
  }
  .ruler i{ position:absolute; left:${14 + (index % 4) * 11}%; top:-16px; width:26px; height:42px; background:#d8283f; border:3px solid #1c1714; border-radius:6px; }
  .foot{ position:absolute; right:100px; bottom:72px; z-index:4; font-size:22px; font-weight:700; color:#6b6157; letter-spacing:3px; }
</style>
</head>
<body>
  <div class="paper"></div>
  <div class="stage">
    <div class="left">
      <span class="kicker"><span class="dot"></span>功能导览 FEATURE ${noLabel}${badge}</span>
      <h2>${card.title}</h2>
      <div class="desc"><span class="mark"></span>${card.desc}</div>
      <div class="points">
${points}
      </div>
    </div>
    <div class="right">
      <div class="shotwrap">
        <div class="seal">${card.no}</div>
        <div class="shot"><img src="../../screenshots/${card.img}" alt="${card.title}" /></div>
      </div>
    </div>
  </div>
  <div class="ruler"><i></i></div>
  <div class="foot">岔页 FORKPAGE · 翻开故事，改写命运</div>
</body>
</html>
`;
}

function writeFeatureCard(card, index, total) {
  const file = path.join(CARDS, card.key + ".html");
  writeFileSync(file, featureCardHtml(card, index, total), "utf8");
  return file;
}

function main() {
  if (!existsSync(REPORT)) throw new Error("缺少 " + REPORT + "，请先运行 node scripts/make-video-v2.mjs");
  if (!existsSync(FRAMES)) throw new Error("缺少帧目录 " + FRAMES);
  const report = JSON.parse(readFileSync(REPORT, "utf8"));
  const fps = report.effectiveFps || 3.44;
  const allFrames = readdirSync(FRAMES).filter((f) => /^f_\d+\.jpg$/.test(f)).sort();
  const totalFrames = allFrames.length;
  if (totalFrames < 50) throw new Error("帧数异常：" + totalFrames);

  const reuseSeg = process.env.REUSE_SEG === "1";
  if (reuseSeg) {
    mkdirSync(SEG, { recursive: true });
    console.log("REUSE_SEG=1：复用已有片段，仅重跑 xfade 与最终编码");
  } else {
    rmSync(SEG, { recursive: true, force: true });
    mkdirSync(SEG, { recursive: true });
  }

  // 场景 → 帧区间（scene.frame 是该场景 push 时的当前帧号，其首帧为 frame+1）。
  const scenes = report.scenes || [];
  const ranges = scenes.map((s, i) => {
    const start = (s.frame || 0) + 1;
    const end = i + 1 < scenes.length ? (scenes[i + 1].frame || totalFrames - 1) + 1 : totalFrames + 1;
    const count = Math.max(1, end - start);
    return { name: s.name, start, count, dur: count / fps };
  });
  console.log("帧总数", totalFrames, "有效帧率", fps, "场景数", ranges.length);

  // 1) 有序片段表：片头 →（功能介绍卡 → 对应录屏场景）… → 片尾。
  const cardByBefore = new Map(FEATURE_CARDS.map((card, i) => [card.before, { card, index: i }]));
  const items = [{ kind: "intro" }];
  for (const rg of ranges) {
    const fc = cardByBefore.get(rg.name);
    if (fc) items.push({ kind: "feature", card: fc.card, cardIndex: fc.index });
    items.push({ kind: "frame", range: rg });
  }
  items.push({ kind: "outro" });

  const segFiles = [];
  let segIdx = 0;
  for (const it of items) {
    const segPath = path.join(SEG, `seg_${String(segIdx).padStart(2, "0")}.mp4`);
    if (reuseSeg && existsSync(segPath)) {
      segFiles.push(segPath);
      segIdx += 1;
      continue;
    }
    if (it.kind === "intro") {
      const png = renderCardPng("intro");
      segFiles.push(renderCardSegment(segIdx, png, 4.6));
    } else if (it.kind === "outro") {
      const png = renderCardPng("outro");
      segFiles.push(renderCardSegment(segIdx, png, 7.2));
    } else if (it.kind === "feature") {
      writeFeatureCard(it.card, it.cardIndex, FEATURE_CARDS.length);
      const png = renderCardPng(it.card.key);
      console.log(
        `功能卡 ${it.card.no}/${FEATURE_CARDS.length}`,
        it.card.title,
        `(${(FEATURE_CARD_DUR).toFixed(1)}s) → ${it.card.before}`,
      );
      segFiles.push(renderCardSegment(segIdx, png, FEATURE_CARD_DUR));
    } else {
      const rg = it.range;
      console.log(`场景 ${rg.name}`, rg.count + "帧", rg.dur.toFixed(1) + "s");
      segFiles.push(renderFrameSegment(segIdx, rg.start, rg.count, fps, rg.dur));
    }
    segIdx += 1;
  }

  // 2) xfade 串联（统一 fade；片头用 fadeblack），末段统一做格式/可选缩放。
  const durations = segFiles.map(probeDuration);
  const inputs = [];
  segFiles.forEach((f) => inputs.push("-i", f));
  const hasMusic = existsSync(MUSIC);
  // -stream_loop 作为时长兜底：若成片略长于 WAV，循环点落在音乐自身淡出/淡入的静音处。
  if (hasMusic) inputs.push("-stream_loop", "-1", "-i", MUSIC);

  let filter = "";
  let acc = durations[0];
  let prev = "0:v";
  for (let i = 1; i < segFiles.length; i++) {
    const offset = Math.max(0, acc - XFADE);
    const out = `vx${i}`;
    const tr = i === 1 ? "fadeblack" : "fade";
    filter += `[${prev}][${i}:v]xfade=transition=${tr}:duration=${XFADE}:offset=${offset.toFixed(3)}[${out}];`;
    acc = acc + durations[i] - XFADE;
    prev = out;
  }
  const totalDur = acc;
  if (FINAL_SCALE_W >= 320) {
    filter += `[${prev}]scale=${FINAL_SCALE_W}:-2:flags=lanczos,format=yuv420p,setsar=1[vout]`;
  } else {
    filter += `[${prev}]format=yuv420p,setsar=1[vout]`;
  }
  console.log(
    "合成后视频时长约",
    totalDur.toFixed(1),
    "s; 片段",
    segFiles.length,
    "个（功能卡",
    FEATURE_CARDS.length,
    "张）; 音乐",
    hasMusic ? "有" : "无",
  );

  if (hasMusic) {
    const fadeOutStart = Math.max(0, totalDur - 3.4).toFixed(2);
    filter +=
      `;[${segFiles.length}:a]atrim=0:${totalDur.toFixed(3)},asetpts=PTS-STARTPTS,` +
      `loudnorm=I=-18:TP=-1.6:LRA=10,aresample=48000,` +
      `afade=t=in:st=0:d=2.2,afade=t=out:st=${fadeOutStart}:d=3.4[aout]`;
  }

  const finalPreset = process.env.V3_PRESET || "medium";
  const args = ["-y", ...inputs, "-filter_complex", filter];
  if (hasMusic) {
    args.push("-map", "[vout]", "-map", "[aout]");
  } else {
    args.push("-map", "[vout]", "-an");
  }
  args.push(
    "-c:v",
    "libx264",
    "-preset",
    finalPreset,
    "-crf",
    String(FINAL_CRF),
    "-pix_fmt",
    "yuv420p",
    "-r",
    "30",
    "-c:a",
    "aac",
    "-b:a",
    FINAL_ABR,
    "-ar",
    "48000",
    "-ac",
    "2",
    "-movflags",
    "+faststart",
    "-t",
    totalDur.toFixed(3),
    OUT,
  );
  run(args, "final-mux");

  const finalDur = probeDuration(OUT);
  const size = readFileSync(OUT).length;
  console.log(
    JSON.stringify(
      {
        out: OUT,
        durationSec: Math.round(finalDur * 10) / 10,
        bytes: size,
        mb: Math.round((size / 1024 / 1024) * 100) / 100,
        scenes: ranges.length,
        featureCards: FEATURE_CARDS.length,
        crf: FINAL_CRF,
        audioBitrate: FINAL_ABR,
        scaleWidth: FINAL_SCALE_W || W,
        music: hasMusic,
      },
      null,
      2,
    ),
  );
}

main();
