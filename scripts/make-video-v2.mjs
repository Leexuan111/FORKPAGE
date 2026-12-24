// 岔页 FORKPAGE 参赛演示素材生成器（纯 Node + CDP，无额外运行时依赖）。
//
// 产出：
//   submission/screenshots/*.png   关键流程高清截图（无字幕/光标遮挡）
//   submission/.work/frames/f_*.jpg 演示视频帧（含字幕条与虚拟光标）
//   submission/.work/assets-report.json  场景与帧统计
//
// 用法：node scripts/make-demo-assets.mjs
// 说明：自动启动 vite preview（4180，服务 dist 生产构建）与独立 headless Chrome。

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "submission");
const SHOT_DIR = path.join(OUT, "screenshots");
const WORK_DIR = path.join(OUT, ".work");
const FRAME_DIR = path.join(WORK_DIR, "frames-v2");
const PROFILE = path.join(WORK_DIR, "chrome-prof-video-v2");
const PORT = 9343;
const BASE_URL = "http://127.0.0.1:4181/";
const CHROME =
  process.env.CHROME_BIN ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

mkdirSync(SHOT_DIR, { recursive: true });
// 每次重跑清空旧帧，避免新跑帧数更少时残留帧被 ffmpeg 误编入视频。
rmSync(FRAME_DIR, { recursive: true, force: true });
mkdirSync(FRAME_DIR, { recursive: true });

let viteProc = null;
let chrome = null;
let killed = false;
let frameNo = 0;
let capturing = false;
const scenes = [];
const failures = [];

function killTree(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
    } else proc.kill("SIGTERM");
  } catch {
    try {
      proc.kill();
    } catch {}
  }
}
function cleanup() {
  if (killed) return;
  killed = true;
  capturing = false;
  killTree(chrome);
  killTree(viteProc);
}
process.on("exit", cleanup);
process.on("SIGINT", () => {
  cleanup();
  process.exit(130);
});

async function waitHttp(url, tries = 80, gap = 250) {
  let last = "not started";
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
      last = "HTTP " + r.status;
    } catch (e) {
      last = String(e?.message || e);
    }
    await sleep(gap);
  }
  throw new Error("preview 服务未就绪 " + url + " : " + last);
}

function startPreview() {
  const viteBin = path.join(ROOT, "node_modules/vite/bin/vite.js");
  viteProc = spawn(
    process.execPath,
    [viteBin, "preview", "--port", "4181", "--strictPort", "--host", "127.0.0.1"],
    { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  viteProc.stdout.on("data", (d) => {
    const s = String(d);
    if (/error|EADDR/i.test(s)) process.stderr.write("[vite-preview] " + s);
  });
  viteProc.stderr.on("data", (d) => process.stderr.write("[vite-preview] " + String(d)));
  return waitHttp(BASE_URL);
}

async function startChrome() {
  chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--remote-debugging-port=" + PORT,
      "--user-data-dir=" + PROFILE,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--window-size=1440,900",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  const getJson = async (p) => {
    const r = await fetch("http://127.0.0.1:" + PORT + p);
    if (!r.ok) throw new Error("CDP HTTP " + r.status);
    return r.json();
  };
  for (let i = 0; i < 80; i++) {
    try {
      await getJson("/json/version");
      break;
    } catch {
      await sleep(250);
    }
  }
  let page;
  for (let i = 0; i < 40 && !page; i++) {
    const list = await getJson("/json/list");
    page = list.find((t) => t.type === "page");
    if (!page) await sleep(250);
  }
  if (!page) throw new Error("未找到 Chrome page target");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  let mid = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id);
      pending.delete(m.id);
      m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++mid;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  await send("Runtime.enable");
  await send("Page.enable");
  // 录制确定性：持久化 profile 可能已写入教程已读标记，导致首启教程不再自动弹出。
  // 在每个新文档的 App 脚本执行前清除该标记，保证场景 1 始终是「首次打开 → 教程自动弹出」。
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: "try{localStorage.removeItem('fork-tutorial-seen-v1');}catch(e){}",
  });
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send("Page.navigate", { url: BASE_URL });
  await sleep(4500);

  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      timeout: 30000,
    });
    if (r.exceptionDetails)
      throw new Error(
        "PAGE: " +
          (r.exceptionDetails.exception?.description || r.exceptionDetails.text),
      );
    return r.result.value;
  };
  const evFn = (fn, ...args) =>
    ev(`(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(",")})`);

  return { send, ev, evFn };
}

/* ------------------------------- 录制辅助 ------------------------------- */

const INSTALL_UI = `(() => {
  if (window.__recInstalled) return;
  window.__recInstalled = true;
  const cap = document.createElement('div');
  cap.id = 'recCap';
  cap.style.cssText = [
    'position:fixed','left:50%','bottom:20px','transform:translateX(-50%)',
    'z-index:2147483646','max-width:1200px','text-align:center',
    'background:linear-gradient(90deg,rgba(17,16,21,.94),rgba(74,18,28,.94))',
    'color:#fff6df','border:1px solid rgba(237,48,41,.6)','border-radius:14px',
    'padding:11px 24px','font:600 20px/1.55 "Microsoft YaHei","PingFang SC",sans-serif',
    'letter-spacing:.4px','box-shadow:0 12px 34px rgba(0,0,0,.5)','pointer-events:none',
    'opacity:0','transition:opacity .25s ease'
  ].join(';');
  document.body.appendChild(cap);
  const cur = document.createElement('div');
  cur.id = 'recCur';
  cur.style.cssText = [
    'position:fixed','left:-120px','top:-120px','z-index:2147483647',
    'transition:left .5s cubic-bezier(.22,1,.36,1),top .5s cubic-bezier(.22,1,.36,1)',
    'pointer-events:none','filter:drop-shadow(0 2px 3px rgba(0,0,0,.5))'
  ].join(';');
  cur.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2 L4 20 L9.2 14.8 L12.8 22 L15.8 20.6 L12.2 13.4 L19.5 13.4 Z" fill="#ffffff" stroke="#111010" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  document.body.appendChild(cur);
  window.__cap = (text) => {
    cap.textContent = text || '';
    cap.style.opacity = text ? '1' : '0';
  };
  window.__ui = (on) => {
    cap.style.display = on ? '' : 'none';
    cur.style.display = on ? '' : 'none';
  };
  window.__pointEl = (el) => {
    if (!el) return false;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    cur.style.left = r.left + r.width / 2 - 5 + 'px';
    cur.style.top = r.top + r.height / 2 - 4 + 'px';
    return true;
  };
  window.__point = (sel) => window.__pointEl(document.querySelector(sel));
  window.__pointText = (sel, text) => {
    const el = [...document.querySelectorAll(sel)].find((b) => b.innerText.includes(text));
    return window.__pointEl(el);
  };
  window.__click = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return false;
    el.click();
    return true;
  };
  window.__clickText = (sel, text) => {
    const el = [...document.querySelectorAll(sel)].find((b) => b.innerText.includes(text));
    if (!el) return false;
    el.click();
    return true;
  };
  window.__pointBook = (name) => {
    const card = [...document.querySelectorAll('.shelf .book')].find((c) => c.innerText.includes(name));
    return window.__pointEl(card?.querySelector('.bookMain') || card);
  };
  window.__openBook = (name) => {
    const card = [...document.querySelectorAll('.shelf .book')].find((c) => c.innerText.includes(name));
    if (!card) return false;
    card.querySelector('.bookMain').click();
    return true;
  };
})()`;

async function main() {
  const tStart = Date.now();
  await startPreview();
  const { send, ev, evFn } = await startChrome();

  const waitSelector = async (expr, tries = 60, gap = 150) => {
    for (let i = 0; i < tries; i++) {
      const ok = await ev(expr).catch(() => false);
      if (ok) return true;
      await sleep(gap);
    }
    return false;
  };

  // 等教程自动弹窗（全新 profile）。
  await waitSelector("!!document.querySelector('.tutorialPanel')", 50, 120);
  await ev(INSTALL_UI);
  await sleep(300);

  // 帧捕获循环（约 3~4 fps 的连续真实画面）。
  const frameLoop = async () => {
    while (capturing) {
      const t = Date.now();
      try {
        const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
        frameNo += 1;
        const name = "f_" + String(frameNo).padStart(5, "0") + ".jpg";
        writeFileSync(path.join(FRAME_DIR, name), Buffer.from(r.data, "base64"));
      } catch {
        /* 单帧失败不中断 */
      }
      const dt = Date.now() - t;
      await sleep(Math.max(70, 270 - dt));
    }
  };
  capturing = true;
  void frameLoop();

  const cap = async (text) => {
    await evFn((t) => window.__cap(t), text);
  };
  const point = async (sel) => evFn((s) => window.__point(s), sel);
  const pointText = async (sel, text) => evFn(([s, t]) => window.__pointText(s, t), [sel, text]);
  const click = async (sel) => evFn((s) => window.__click(s), sel);
  const clickText = async (sel, text) => evFn(([s, t]) => window.__clickText(s, t), [sel, text]);

  const shot = async (name) => {
    try {
      await ev("window.__ui(false)");
      await sleep(180);
      const r = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(path.join(SHOT_DIR, name + ".png"), Buffer.from(r.data, "base64"));
      await ev("window.__ui(true)");
      console.log("shot:", name);
    } catch (e) {
      failures.push("shot " + name + ": " + String(e).slice(0, 120));
    }
  };

  const scene = async (name, caption, holdMs, action, after) => {
    const started = Date.now();
    scenes.push({ name, caption, frame: frameNo, atMs: started - tStart });
    console.log("scene:", name);
    let failed = null;
    try {
      await cap(caption);
      if (action) await action();
      await sleep(holdMs);
    } catch (e) {
      failed = e;
      failures.push(name + ": " + (e instanceof Error ? e.message : String(e)));
      console.error("[scene-fail]", name, e instanceof Error ? e.message : e);
    }
    // 场景结束先收字幕并等淡出，避免导航后的新背景上残留上一场景字幕。
    try {
      await cap("");
      await sleep(340);
      if (!failed && after) await after();
    } catch (e2) {
      failures.push(name + " after: " + (e2 instanceof Error ? e2.message : String(e2)));
      console.error("[scene-after-fail]", name, e2 instanceof Error ? e2.message : e2);
    }
  };

  /* ------------------------------ 分镜脚本 ------------------------------ */

  await scene(
    "01-tutorial",
    "五章图文教程，四种开局快速上手",
    4200,
    async () => {
      let tuOk = await waitSelector("!!document.querySelector('.tutorialPanel .tuChip')", 20, 120);
      if (!tuOk) {
        // 兜底：已读标记未被清除等情况下，走右上角「使用教程」入口手动打开。
        await pointText("header button", "使用教程");
        await sleep(300);
        await clickText("header button", "使用教程");
        tuOk = await waitSelector("!!document.querySelector('.tutorialPanel .tuChip')", 30, 120);
      }
      if (!tuOk) failures.push("01-tutorial: 教程弹窗未打开");
      await sleep(2600); // 让教程弹窗与字幕先停留几秒。
      // 演示目录锚点跳转。
      await evFn(() => document.querySelectorAll(".tutorialPanel .tuChip")[1]?.click());
      await sleep(700);
      await evFn(() => document.querySelectorAll(".tutorialPanel .tuChip")[0]?.click());
      await sleep(500);
      await shot("01-tutorial");
      await point(".tutorialPanel .tuStart");
      await sleep(650);
      await click(".tutorialPanel .tuStart");
      await waitSelector("!document.querySelector('.tutorialPanel')", 30, 100);
    },
  );

  await scene(
    "02-home-hero",
    "翻开故事，改写命运",
    8000,
    async () => {
      await sleep(1400); // 等 SVG 插画与入场动画稳定
      await shot("02-home-hero");
    },
  );

  await scene(
    "03-bookshelf",
    "四本内置书，309 个预制节点",
    6500,
    async () => {
      await evFn(() => {
        const shelf = document.querySelector(".shelf");
        if (shelf) shelf.scrollLeft = 0;
        const h = [...document.querySelectorAll(".library h2")].find((x) =>
          x.innerText.includes("我的书架"),
        );
        h?.scrollIntoView({ block: "start" });
        window.scrollBy(0, -70);
      });
      await sleep(900);
      await shot("03-bookshelf");
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(500);
    },
  );

  await scene(
    "04-settings",
    "三家协议兼容，Token 用量一目了然",
    7500,
    async () => {
      await pointText("header button", "API 设置");
      await sleep(600);
      await clickText("header button", "API 设置");
      await waitSelector("!!document.querySelector('[role=\"dialog\"][aria-label=\"API 设置\"]')");
      await sleep(800);
      await evFn(() =>
        document.querySelector('[role="dialog"][aria-label="API 设置"] .usageChart')
          ?.scrollIntoView({ block: "center" }),
      );
      await sleep(700);
      await shot("04-settings-usage");
      await evFn(() =>
        document.querySelector('[role="dialog"][aria-label="API 设置"]')
          ?.scrollTo({ top: 0, behavior: "instant" }),
      );
      await sleep(400);
      await shot("04-settings");
      await point('[role="dialog"][aria-label="API 设置"] button[aria-label="关闭"]');
      await sleep(500);
      await click('[role="dialog"][aria-label="API 设置"] button[aria-label="关闭"]');
      await waitSelector("!document.querySelector('[role=\"dialog\"][aria-label=\"API 设置\"]')", 30, 100);
    },
  );

  await scene(
    "05-editor",
    "三栏可视化编辑，保存即成可玩剧本",
    8500,
    async () => {
      await pointText("button", "可视化剧本");
      await sleep(550);
      await clickText("button", "可视化剧本");
      await waitSelector("!!document.querySelector('.editorMask .editorPanel')");
      await sleep(700);
      const filled = await evFn(() => {
        const b = [...document.querySelectorAll(".editorMask button")].find((x) =>
          x.innerText.includes("填入最小示例"),
        );
        b?.click();
        return !!b;
      });
      if (!filled) throw new Error("未找到填入最小示例按钮");
      await sleep(900);
      await evFn(() =>
        document.querySelector(".editorMask .editorPanel")?.scrollTo({ top: 0, behavior: "instant" }),
      );
      await sleep(400);
      await shot("05-editor");
      await pointText(".editorMask button", "保存到书架");
      await sleep(600);
      await clickText(".editorMask button", "保存到书架");
      await waitSelector("!document.querySelector('.editorMask')", 50, 120);
      await sleep(700);
    },
  );

  await scene(
    "06-newbook",
    "数字键选择，分支结局本地运行",
    5500,
    async () => {
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(400);
      await evFn((n) => window.__pointBook(n), "雾港旧书店");
      await sleep(700);
      await evFn((n) => window.__openBook(n), "雾港旧书店");
      await waitSelector("document.querySelectorAll('.option').length >= 2", 60, 120);
      await sleep(900);
      await shot("06-newbook-reader");
      // 键盘按 1 选择第一项（与 E2E 相同的事件路径）。
      await evFn(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true })));
      await waitSelector("!!document.querySelector('.ending.dead')", 50, 120);
      await sleep(1200);
    },
  );

  await scene(
    "07-ending-gallery",
    "陨落结局自动收录，可生成分享卡",
    7000,
    async () => {
      await shot("07-dead-ending");
      await pointText(".rtabs button", "图鉴");
      await sleep(550);
      await clickText(".rtabs button", "图鉴");
      await sleep(900);
      await shot("08-gallery");
    },
    async () => {
      await point('.rhead button[aria-label="返回书架"]');
      await sleep(450);
      await click('.rhead button[aria-label="返回书架"]');
      await waitSelector("!!document.querySelector('.shelf .book')", 50, 100);
      await sleep(500);
    },
  );

  await scene(
    "08-demo-reader",
    "《零点回程》103 节点，点开即玩",
    7500,
    async () => {
      await evFn((n) => window.__pointBook(n), "零点回程");
      await sleep(600);
      await evFn((n) => window.__openBook(n), "零点回程");
      await waitSelector("!!document.querySelector('.rtabs')", 60, 120);
      // 体验书首次打开有异步水合门。
      if (!(await ev("!!document.querySelector('.option')"))) {
        for (let i = 0; i < 80; i++) {
          const started = await evFn(() => {
            const b = [...document.querySelectorAll(".infoView button")].find((x) =>
              /开始游玩|开始故事|预制主线起点|开始一条新路线/.test(x.innerText),
            );
            if (b) {
              b.click();
              return true;
            }
            return false;
          });
          if (started) break;
          if (await ev("!!document.querySelector('.option')")) break;
          await sleep(120);
        }
      }
      await waitSelector("document.querySelectorAll('.option').length >= 2", 80, 120);
      await sleep(1100);
      await shot("09-demo-reader");
      await point(".option");
      await sleep(600);
      await click(".option");
      await waitSelector("!!document.querySelector('.scene') && !document.querySelector('.writing')", 60, 120);
      await sleep(1600);
      await shot("10-demo-scene");
    },
  );

  await scene(
    "09-graph",
    "真实分叉树，一键跳回任意节点",
    9000,
    async () => {
      // 人为走出一条小分叉，让图谱更有内容（与 E2E s9 相同路径）。
      if (await ev("!!document.querySelector('.option')")) {
        await click(".option");
        await sleep(1100);
        await ev("document.querySelector('.backStep')?.click()");
        await sleep(700);
        await ev("document.querySelector('.backStep')?.click()");
        await sleep(700);
        const opts = await ev("document.querySelectorAll('.option').length");
        if (opts >= 2) {
          await ev("document.querySelectorAll('.option')[1].click()");
          await sleep(1300);
        }
      }
      await pointText(".rtabs button", "图谱");
      await sleep(550);
      await clickText(".rtabs button", "图谱");
      await waitSelector("!!document.querySelector('.graphSvg .nodeDot')", 40, 120);
      await sleep(1100);
      await shot("11-graph");
      await evFn(() =>
        (document.querySelector(".gNode.current") || document.querySelector(".gNode"))?.dispatchEvent(
          new MouseEvent("click", { bubbles: true }),
        ),
      );
      await sleep(700);
      await shot("12-graph-card");
    },
    async () => {
      const hasJump = await evFn(() =>
        [...(document.querySelector(".graphCard")?.querySelectorAll("button") || [])].some((b) =>
          b.innerText.includes("回到此节点"),
        ),
      );
      if (hasJump) {
        await pointText(".graphCard button", "回到此节点");
        await sleep(450);
        await clickText(".graphCard button", "回到此节点");
        await sleep(1100);
      }
    },
  );

  await scene(
    "10-search",
    "章节、节点、选项全文检索高亮",
    7000,
    async () => {
      // 必须在切到搜索 Tab 前，从剧情页 .scene 提取真实关键词（与 scripts/e2e.mjs s9 同法）。
      const keyword =
        (await evFn(() => {
          const t = document.querySelector(".scene")?.textContent || "";
          const runs = t.match(/[一-鿿]{4,}/g) || [];
          const run = runs.find((r) => r.length >= 4) || "";
          return run.slice(1, 3);
        })) || "青石";
      await pointText(".rtabs button", "搜索");
      await sleep(500);
      await clickText(".rtabs button", "搜索");
      await sleep(700);
      await evFn((kw) => {
        const input = document.querySelector(".searchBox input");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(input, kw);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }, keyword);
      await waitSelector("document.querySelectorAll('.searchView .hit mark').length >= 1", 30, 120);
      await sleep(900);
      const hitCount = await ev("document.querySelectorAll('.searchView .hit').length");
      console.log("search keyword:", keyword, "hits:", hitCount);
      if (!hitCount) failures.push("10-search: 关键词无命中 " + keyword);
      await shot("13-search");
    },
    async () => {
      await point('.rhead button[aria-label="返回书架"]');
      await sleep(450);
      await click('.rhead button[aria-label="返回书架"]');
      await waitSelector("!!document.querySelector('.shelf .book')", 50, 100);
      await sleep(500);
    },
  );

  await scene(
    "11-celadon",
    "经典绯红 × 青瓷书灯双主题",
    8500,
    async () => {
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(400);
      await evFn(() => {
        const select = document.querySelector("header .themePick select");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
        setter.call(select, "celadon");
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await sleep(1300); // 等颜色过渡与青瓷插画加载
      await shot("14-celadon-home");
    },
    async () => {
      // 视频停留展示青瓷主题后，再切回经典绯红，供收尾与天明场景使用。
      await evFn(() => {
        const select = document.querySelector("header .themePick select");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set;
        setter.call(select, "fork");
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await sleep(900);
    },
  );

  await scene(
    "12-tianming",
    "81 万字长篇，7 篇主线零 Token",
    9000,
    async () => {
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(300);
      await evFn((n) => window.__pointBook(n), "请活到天明时分");
      await sleep(600);
      await evFn((n) => window.__openBook(n), "请活到天明时分");
      await waitSelector("!!document.querySelector('.rtabs')", 80, 120);
      await waitSelector("!document.querySelector('.hydrateGate')", 60, 150);
      await sleep(900);
      // 全新导入书无当前节点，Reader 默认落在「篇章」信息页：先拍烘焙目录。
      await ev("document.querySelector('.rcol')?.scrollTo({top:0,behavior:'instant'})");
      await sleep(500);
      await shot("15-tianming");
      // 点击信息页红色主按钮「回到预制主线起点」（本地 jump，不调用模型）。
      const startLabel = await evFn(() => {
        const btn = [...document.querySelectorAll(".infoView button")].find((b) =>
          /回到预制主线起点|开始游玩|开始一条新路线|开始故事/.test(b.innerText),
        );
        if (btn) {
          btn.scrollIntoView({ block: "center", behavior: "instant" });
          btn.click();
          return btn.innerText.trim();
        }
        return "";
      });
      console.log("tianming start button:", startLabel || "(none)");
      if (!startLabel) {
        // 兜底：切到剧情 Tab，点空状态里的开始按钮。
        await pointText(".rtabs button", "剧情");
        await sleep(400);
        await clickText(".rtabs button", "剧情");
        await sleep(500);
        await evFn(() => {
          const btn = [...document.querySelectorAll(".emptyCard button")].find((b) =>
            /开始游玩|进入故事/.test(b.innerText),
          );
          btn?.click();
        });
      }
      // 只认“可见”的选项，避免隐藏 Tab 里的 DOM 节点造成误判。
      const visibleOpts =
        "[...document.querySelectorAll('.option')].filter((e)=>{const r=e.getBoundingClientRect();return r.width>20&&r.height>8&&e.offsetParent!==null;}).length";
      const optOk = await waitSelector(visibleOpts + " >= 2", 80, 150);
      if (!optOk) failures.push("12-tianming: 未出现可见选项（start=" + startLabel + "）");
      await sleep(1300);
      await ev("document.querySelector('.rcol')?.scrollTo({top:0,behavior:'instant'})");
      await sleep(500);
      await shot("16-tianming-play");
      await point(".option");
      await sleep(550);
      await click(".option");
      await sleep(2200);
    },
    async () => {
      await point('.rhead button[aria-label="返回书架"]');
      await sleep(450);
      await click('.rhead button[aria-label="返回书架"]');
      await waitSelector("!!document.querySelector('.shelf .book')", 50, 100);
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(500);
    },
  );

  await scene(
    "13-theater",
    "自动剧场：打字机播放，三档速度",
    9000,
    async () => {
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(300);
      await evFn((n) => window.__pointBook(n), "零点回程");
      await sleep(500);
      await evFn((n) => window.__openBook(n), "零点回程");
      await waitSelector("!!document.querySelector('.rtabs')", 60, 120);
      if (!(await ev("!!document.querySelector('.option')"))) {
        for (let i = 0; i < 80; i++) {
          const started = await evFn(() => {
            const b = [...document.querySelectorAll(".infoView button")].find((x) =>
              /开始游玩|开始故事|预制主线起点|开始一条新路线/.test(x.innerText),
            );
            if (b) {
              b.click();
              return true;
            }
            return false;
          });
          if (started) break;
          if (await ev("!!document.querySelector('.option')")) break;
          await sleep(120);
        }
      }
      await waitSelector("document.querySelectorAll('.option').length >= 2", 80, 120);
      await sleep(800);
      await point('[data-testid="theater-toggle"]');
      await sleep(450);
      await click('[data-testid="theater-toggle"]');
      await waitSelector("!!document.querySelector('[data-testid=\"theater-bar\"]')", 30, 120);
      await sleep(500);
      // 切到快速档（兼容 data-speed 属性或按钮文案两种实现）。
      await evFn(() => {
        const b =
          document.querySelector('[data-testid="theater-bar"] [data-speed="fast"]') ||
          [...document.querySelectorAll(".theaterSpeedBtn")].find((x) => x.innerText.includes("快"));
        b?.click();
        return !!b;
      });
      await sleep(2200); // 拍到打字机进行中
      await shot("18-theater");
      await sleep(4200); // 经历停留倒计时与至少一次自动选择
      await shot("19-theater-play");
      await sleep(1200);
    },
    async () => {
      await evFn(() => document.querySelector('[data-testid="theater-exit"]')?.click());
      await sleep(500);
      await point('.rhead button[aria-label="返回书架"]');
      await sleep(350);
      await click('.rhead button[aria-label="返回书架"]');
      await waitSelector("!!document.querySelector('.shelf .book')", 50, 100);
      await sleep(450);
    },
  );

  await scene(
    "14-timeline",
    "时间线与篇章，任意节点回溯改命",
    6000,
    async () => {
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(300);
      await evFn((n) => window.__pointBook(n), "零点回程");
      await sleep(500);
      await evFn((n) => window.__openBook(n), "零点回程");
      await waitSelector("!!document.querySelector('.rtabs')", 60, 120);
      if (!(await ev("!!document.querySelector('.option')"))) {
        for (let i = 0; i < 80; i++) {
          const started = await evFn(() => {
            const b = [...document.querySelectorAll(".infoView button")].find((x) =>
              /开始游玩|开始故事|预制主线起点|开始一条新路线/.test(x.innerText),
            );
            if (b) {
              b.click();
              return true;
            }
            return false;
          });
          if (started) break;
          if (await ev("!!document.querySelector('.option')")) break;
          await sleep(120);
        }
      }
      await sleep(700);
      await pointText(".rtabs button", "时间线");
      await sleep(450);
      await clickText(".rtabs button", "时间线");
      await waitSelector("!!document.querySelector('.historyView .timeline')", 40, 120);
      await sleep(1100);
      await shot("20-timeline");
      await pointText(".rtabs button", "篇章");
      await sleep(400);
      await clickText(".rtabs button", "篇章");
      await sleep(900);
      await shot("21-chapters");
    },
    async () => {
      await point('.rhead button[aria-label="返回书架"]');
      await sleep(350);
      await click('.rhead button[aria-label="返回书架"]');
      await waitSelector("!!document.querySelector('.shelf .book')", 50, 100);
      await sleep(450);
    },
  );

  await scene(
    "15-achievements",
    "九枚徽章，一键生成 PNG 成就报告",
    8000,
    async () => {
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(500);
      await point('[data-testid="achievements-open"]');
      await sleep(500);
      await click('[data-testid="achievements-open"]');
      await waitSelector("!!document.querySelector('.achMask .achPanel')", 40, 120);
      await sleep(1500);
      await shot("22-achievements");
      await point('[data-testid="report-generate"]');
      await sleep(500);
      await click('[data-testid="report-generate"]');
      await waitSelector("!!document.querySelector('[data-testid=\"report-canvas\"]')", 40, 150);
      await sleep(1800); // 等 Canvas 绘制与弹窗预览
      await evFn(() =>
        document.querySelector('[data-testid="report-canvas"]')?.scrollIntoView({ block: "center" }),
      );
      await sleep(700);
      await shot("23-report-card");
      await sleep(1200);
    },
    async () => {
      await evFn(() => document.querySelector('[data-testid="achievements-close"]')?.click());
      await sleep(500);
    },
  );

  await scene(
    "16-end",
    "自动剧场 × 成就报告 × 分支图谱",
    5200,
    async () => {
      await ev("window.scrollTo({top:0,behavior:'instant'})");
      await sleep(800);
      await shot("17-final-home");
    },
  );

  /* ------------------------------- 收尾 ------------------------------- */

  const elapsedSec = (Date.now() - tStart) / 1000;
  capturing = false;
  await sleep(500);
  const frames = readdirSync(FRAME_DIR).filter((f) => f.endsWith(".jpg")).length;
  const report = {
    baseUrl: BASE_URL,
    elapsedSec: Math.round(elapsedSec * 10) / 10,
    frames,
    effectiveFps: Math.round((frames / elapsedSec) * 100) / 100,
    scenes,
    failures,
    screenshots: readdirSync(SHOT_DIR).filter((f) => f.endsWith(".png")),
  };
  writeFileSync(path.join(WORK_DIR, "assets-report-v2.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  cleanup();
  setTimeout(() => process.exit(failures.length ? 2 : 0), 400);
}

main().catch((e) => {
  console.error(e);
  failures.push("FATAL: " + (e?.stack || String(e)));
  try {
    writeFileSync(
      path.join(WORK_DIR, "assets-report-v2.json"),
      JSON.stringify({ failures }, null, 2),
    );
  } catch {}
  cleanup();
  setTimeout(() => process.exit(1), 400);
});
