// 岔页 FORKPAGE 端到端冒烟（纯 Node + CDP，无需额外依赖）。
//
// 用法：
//   npm run e2e                 # 自动启动 5199 端口的 vite，再启动独立 Chrome
//   E2E_URL=http://localhost:5173 npm run e2e   # 复用已运行的 dev server
//
// 环境变量：
//   E2E_URL      已运行的页面地址（提供后不再自动启动 vite）
//   E2E_PORT     Chrome CDP 端口，默认 9340
//   E2E_PROFILE  Chrome 用户目录，默认 node_modules/.cache/chrome-prof-e2e
//   CHROME_BIN   Chrome 可执行文件路径
//
// 覆盖：书架回归（工具按钮仅管理模式可见）、设置面板省钱区、可视化编辑器最小示例
// 保存→零 API 游玩→键盘选择→结局图鉴、选项固化后回退重选不新增节点、阅读主题、
// 天明入口回归、青瓷主题切换与刷新持久（s8）、全文搜索与分支图谱（s9）、
// 流式开关与用量图表/CSV 入口（s10）。

import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.env.E2E_PORT || 9340);
const PROFILE =
  process.env.E2E_PROFILE ||
  path.join(ROOT, "node_modules/.cache/chrome-prof-e2e-" + Date.now());
const SHOT_DIR = path.join(ROOT, "node_modules/.cache/shots-e2e");
const REPORT = path.join(ROOT, "node_modules/.cache/e2e-report.json");
const CHROME =
  process.env.CHROME_BIN ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const OWN_SERVER = !process.env.E2E_URL;
const BASE_URL = process.env.E2E_URL || "http://127.0.0.1:5199/";
mkdirSync(SHOT_DIR, { recursive: true });

const report = { baseUrl: BASE_URL, steps: {}, consoleErrors: [], shots: [] };

let viteProc = null;
let chrome = null;
let killed = false;

function killTree(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
    } else {
      proc.kill("SIGTERM");
    }
  } catch {
    try {
      proc.kill();
    } catch {}
  }
}

function cleanup() {
  if (killed) return;
  killed = true;
  killTree(chrome);
  if (OWN_SERVER) killTree(viteProc);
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
      const r = await fetch(url, { method: "GET" });
      if (r.ok) return;
      last = "HTTP " + r.status;
    } catch (e) {
      last = String(e?.message || e);
    }
    await sleep(gap);
  }
  throw new Error("服务未就绪 " + url + " : " + last);
}

async function startVite() {
  const viteBin = path.join(ROOT, "node_modules/vite/bin/vite.js");
  viteProc = spawn(
    process.execPath,
    [viteBin, "--port", "5199", "--strictPort", "--host", "127.0.0.1"],
    { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  viteProc.stdout.on("data", (d) => {
    const s = String(d);
    if (/error|EADDR/i.test(s)) process.stderr.write("[vite] " + s);
  });
  viteProc.stderr.on("data", (d) => process.stderr.write("[vite] " + String(d)));
  await waitHttp(BASE_URL);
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
      "--window-size=1440,1000",
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
  );
  const getJson = async (p) => {
    const r = await fetch("http://127.0.0.1:" + PORT + p);
    if (!r.ok) throw new Error("CDP HTTP " + r.status);
    return r.json();
  };
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try {
      await getJson("/json/version");
      ready = true;
      break;
    } catch {
      await sleep(250);
    }
  }
  if (!ready) throw new Error("Chrome CDP 未就绪（检查 CHROME_BIN 路径）");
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
    } else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      report.consoleErrors.push(
        (m.params.args || [])
          .map((a) => a.value ?? a.description ?? a.type)
          .join(" ")
          .slice(0, 400),
      );
    } else if (m.method === "Runtime.exceptionThrown") {
      report.consoleErrors.push(
        "EXCEPTION: " +
          (m.params.exceptionDetails.exception?.description ||
            m.params.exceptionDetails.text),
      );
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
          (r.exceptionDetails.exception?.description ||
            r.exceptionDetails.text),
      );
    return r.result.value;
  };
  const evFn = (fn, ...args) =>
    ev(
      `(${fn.toString()})(${args.map((a) => JSON.stringify(a)).join(",")})`,
    );
  const shot = async (name) => {
    try {
      const r = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(path.join(SHOT_DIR, name + ".png"), Buffer.from(r.data, "base64"));
      report.shots.push(name);
    } catch (e) {
      report.shots.push(name + " FAIL " + String(e).slice(0, 60));
    }
  };
  const run = async (key, fn) => {
    try {
      const data = await fn();
      if (data && typeof data === "object" && data.error)
        report.steps[key] = { ok: false, error: data.error, data };
      else report.steps[key] = { ok: true, data };
    } catch (e) {
      report.steps[key] = {
        ok: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  };
  return { ev, evFn, shot, run };
}

/* ------------------------------- 测试步骤 ------------------------------- */

async function main() {
  try {
  if (OWN_SERVER) await startVite();
  const { ev, evFn, shot, run } = await startChrome();

  // S0a 首次进入：使用教程自动弹窗，内容完整，目录可跳转。
  await run("s0a_tutorial_auto_open", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      let panel = null;
      for (let i = 0; i < 50; i++) {
        panel = document.querySelector(".tutorialPanel");
        if (panel) break;
        await sleep(120);
      }
      if (!panel) return { error: "全新 profile 首次进入未自动弹出使用教程" };
      const chips = panel.querySelectorAll(".tuChip").length;
      const text = panel.innerText;
      const result = {
        autoOpened: true,
        chips,
        hasStartWays: text.includes("四种方式开始一个故事"),
        hasApiSaving: text.includes("省 API 额度"),
        hasEditor: text.includes("可视化剧本编辑器"),
        hasShortcuts: text.includes("Esc"),
        hasFooterHint: text.includes("使用教程"),
      };
      if (chips !== 5) return { error: "教程目录应为 5 个锚点", ...result };
      if (!result.hasStartWays || !result.hasApiSaving || !result.hasEditor || !result.hasShortcuts)
        return { error: "教程内容缺项", ...result };
      // 点第一个目录 chip，平滑滚动不应报错。
      panel.querySelector(".tuChip").click();
      await sleep(500);
      return result;
    }),
  );
  await shot("00-tutorial-auto");

  // S0b 关闭教程 → 已读标记写入 → 主页入口可再次打开 → X 可关。
  await run("s0b_tutorial_close_reopen", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const panel0 = document.querySelector(".tutorialPanel");
      panel0.querySelector(".tuStart").click();
      for (let i = 0; i < 30; i++) {
        if (!document.querySelector(".tutorialPanel")) break;
        await sleep(100);
      }
      const closedByStart = !document.querySelector(".tutorialPanel");
      const seen = localStorage.getItem("fork-tutorial-seen-v1");
      const entry = [...document.querySelectorAll("header .headActions button")].find((b) =>
        b.innerText.includes("使用教程"),
      );
      if (!entry) return { error: "主页右上角缺少使用教程入口", closedByStart, seenSet: !!seen };
      entry.click();
      for (let i = 0; i < 30; i++) {
        if (document.querySelector(".tutorialPanel")) break;
        await sleep(100);
      }
      const reopened = !!document.querySelector(".tutorialPanel");
      document
        .querySelector('.tutorialPanel .bar button[aria-label="关闭教程"]')
        .click();
      for (let i = 0; i < 30; i++) {
        if (!document.querySelector(".tutorialPanel")) break;
        await sleep(100);
      }
      const closedByX = !document.querySelector(".tutorialPanel");
      const out = { closedByStart, seenSet: !!seen, entryExists: true, reopened, closedByX };
      if (!closedByStart || !seen || !reopened || !closedByX)
        return { error: "教程关闭/重开链路异常", ...out };
      return out;
    }),
  );

  // S1 书架首屏：默认 4 本书、工具按钮隐藏、两个新入口存在。
  await run("s1_home_defaults", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 60; i++) {
        if (document.querySelectorAll(".shelf .book").length >= 4) break;
        await sleep(150);
      }
      const cards = [...document.querySelectorAll(".shelf .book")];
      const toolsHidden = cards.every((c) => {
        const t = c.querySelector(".bookTools");
        return !t || getComputedStyle(t).display === "none";
      });
      return {
        cards: cards.length,
        titles: cards.map((c) => c.querySelector("h3")?.textContent),
        toolsHidden,
        scriptEntry: [...document.querySelectorAll("button")].some((b) =>
          b.innerText.includes("可视化剧本"),
        ),
        urlEntry: [...document.querySelectorAll(".library button")].some((b) =>
          b.innerText.includes("链接导入"),
        ),
      };
    }),
  );
  await shot("01-home");

  // S2 API 设置：省钱模式、便宜模型、每日上限、用量面板均存在。
  await run("s2_settings_economy_usage", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      [...document.querySelectorAll("header button")].find((b) =>
        b.innerText.includes("API 设置"),
      ).click();
      for (let i = 0; i < 40; i++) {
        if (document.querySelector('[role="dialog"][aria-label="API 设置"]')) break;
        await sleep(100);
      }
      const dlg = document.querySelector('[role="dialog"][aria-label="API 设置"]');
      if (!dlg) return { error: "设置对话框未打开" };
      const text = dlg.innerText;
      const setReactValue = (el, value) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };
      // 幂等：无论上次运行是否开过经济模式，最终确保为开。
      // 注意对话框里还有「完整 URL」复选框，必须按文案定位经济模式。
      const economyLabel = [...dlg.querySelectorAll("label")].find((l) =>
        l.innerText.includes("经济模式"),
      );
      const economy = economyLabel?.querySelector('input[type="checkbox"]');
      if (!economy) return { error: "未找到经济模式复选框" };
      if (!economy.checked) economy.click();
      await sleep(80);
      const cheap = dlg.querySelector('input[placeholder*="mini"]');
      setReactValue(cheap, "mini-test");
      const limit = dlg.querySelector('input[type="number"]');
      setReactValue(limit, "123456");
      await sleep(80);
      const cells = [...dlg.querySelectorAll(".usageCell b")].map((b) => b.textContent);
      [...dlg.querySelectorAll("button")].find((b) => b.innerText.trim() === "保存设置").click();
      for (let i = 0; i < 30; i++) {
        if (!document.querySelector('[role="dialog"][aria-label="API 设置"]')) break;
        await sleep(100);
      }
      const persisted = JSON.parse(localStorage.getItem("fork-model") || "{}");
      const result = {
        hasEconomyText: text.includes("经济模式"),
        hasCheapModel: text.includes("解析 / 创作专用模型"),
        hasDailyLimit: text.includes("每日 token 上限"),
        usageCells: cells,
        economyChecked: economy.checked,
        persistedEconomy: persisted.economy === true,
        persistedCheap: persisted.cheapModel === "mini-test",
        persistedLimit: persisted.dailyTokenLimit === 123456,
        dialogClosed: !document.querySelector('[role="dialog"]'),
      };
      if (
        !result.hasEconomyText ||
        !result.hasCheapModel ||
        !result.hasDailyLimit ||
        cells.length !== 4 ||
        !result.economyChecked ||
        !result.persistedEconomy ||
        !result.persistedCheap ||
        !result.persistedLimit ||
        !result.dialogClosed
      )
        return { error: "设置面板断言失败", ...result };
      return result;
    }),
  );
  await shot("02-settings");

  // S3 可视化编辑器：打开 → 填最小示例 → 保存 → 书架出现新书。
  await run("s3_editor_save_example", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      [...document.querySelectorAll("button")].find((b) =>
        b.innerText.includes("可视化剧本"),
      ).click();
      for (let i = 0; i < 40; i++) {
        if (document.querySelector(".editorMask .editorPanel")) break;
        await sleep(100);
      }
      const mask = document.querySelector(".editorMask .editorPanel");
      [...mask.querySelectorAll("button")].find((b) =>
        b.innerText.includes("填入最小示例"),
      ).click();
      await sleep(300);
      const titleInput = mask.querySelector('input[placeholder*="雾港"]');
      const titleOk = titleInput?.value.includes("雾港旧书店");
      const saveBtn = [...mask.querySelectorAll("button")].find((b) =>
        b.innerText.includes("保存到书架"),
      );
      const saveEnabled = !saveBtn.disabled;
      saveBtn.click();
      for (let i = 0; i < 60; i++) {
        if (!document.querySelector(".editorMask")) break;
        await sleep(120);
      }
      await sleep(400);
      return {
        editorOpened: !!mask,
        titleOk,
        saveEnabled,
        editorClosed: !document.querySelector(".editorMask"),
        cardOnShelf: [...document.querySelectorAll(".shelf .book h3")].some((h) =>
          h.textContent.includes("雾港旧书店"),
        ),
      };
    }),
  );
  await shot("03-editor-saved");

  // S4 打开编辑器产物：键盘按 1 选第一项 → 死亡结局 → 图鉴收录 1 张。
  await run("s4_script_keyboard_gallery", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const card = [...document.querySelectorAll(".shelf .book")].find((c) =>
        c.innerText.includes("雾港旧书店"),
      );
      card.querySelector(".bookMain").click();
      for (let i = 0; i < 60; i++) {
        if (document.querySelectorAll(".option").length >= 2) break;
        await sleep(120);
      }
      const optionCount = document.querySelectorAll(".option").length;
      // 键盘快捷键：数字 1 触发第一个选项（编辑器书为纯预制，零请求）。
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "1", bubbles: true }));
      for (let i = 0; i < 50; i++) {
        if (document.querySelector(".ending.dead")) break;
        await sleep(120);
      }
      const dead = !!document.querySelector(".ending.dead");
      const shareBtn = [...document.querySelectorAll(".ending button")].some((b) =>
        b.innerText.includes("保存结局卡"),
      );
      // 图鉴 tab
      [...document.querySelectorAll(".rtabs button")].find((b) =>
        b.innerText.includes("图鉴"),
      ).click();
      await sleep(400);
      const cards = document.querySelectorAll(".galleryView .endingCard:not(.locked)").length;
      const locked = document.querySelectorAll(".galleryView .endingCard.locked").length;
      const meter = !!document.querySelector(".galleryMeter i");
      return { optionCount, dead, shareBtn, collected: cards, locked, meter };
    }),
  );
  await shot("04-gallery");

  // S5 阅读主题切换（图鉴页切回剧情页后设置在篇章页）。
  await run("s5_reader_theme_prefs", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      [...document.querySelectorAll(".rtabs button")].find((b) =>
        b.innerText.includes("篇章"),
      ).click();
      await sleep(300);
      const hasFontSlider = [...document.querySelectorAll(".prefLine span")].some((s) =>
        s.textContent.includes("正文字号"),
      );
      const dark = [...document.querySelectorAll(".themeChip")].find((b) =>
        b.innerText.includes("夜间"),
      );
      dark.click();
      await sleep(150);
      const darkOn = document.querySelector(".reader")?.getAttribute("data-theme") === "dark";
      const sepia = [...document.querySelectorAll(".themeChip")].find((b) =>
        b.innerText.includes("米黄"),
      );
      sepia.click();
      await sleep(150);
      const sepiaOn = document.querySelector(".reader")?.getAttribute("data-theme") === "sepia";
      const persisted = JSON.parse(localStorage.getItem("fork-reader-prefs-v1") || "{}");
      // 回到剧情页，返回书架
      [...document.querySelectorAll(".rtabs button")].find((b) =>
        b.innerText.includes("剧情"),
      ).click();
      await sleep(200);
      document.querySelector('.rhead button[aria-label="返回书架"]').click();
      for (let i = 0; i < 50; i++) {
        if (document.querySelector(".shelf .book")) break;
        await sleep(100);
      }
      return { hasFontSlider, darkOn, sepiaOn, persistedTheme: persisted.theme };
    }),
  );
  await shot("05-theme");

  // S6 选项固化：demo0 首次选择后节点数 N1；回退重选同一项走缓存，节点数不增长。
  await run("s6_choice_persist_no_dup", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const openDemo = () => {
        const card = [...document.querySelectorAll(".shelf .book")].find((c) =>
          c.querySelector("h3").textContent === "零点回程",
        );
        card.querySelector(".bookMain").click();
      };
      openDemo();
      for (let i = 0; i < 60; i++) {
        if (document.querySelector(".rtabs")) break;
        await sleep(120);
      }
      await sleep(200);
      // 体验书首次打开先挂目录轻桩再异步水合：轮询等真正的「开始游玩」按钮出现，
      // 水合遮罩（.hydrateGate）存在期间点击会被拦截。
      if (!document.querySelector(".option")) {
        for (let i = 0; i < 80; i++) {
          const startBtn = [...document.querySelectorAll(".infoView button")].find((b) =>
            /开始游玩|开始故事|预制主线起点|开始一条新路线/.test(b.innerText),
          );
          if (startBtn) {
            startBtn.click();
            break;
          }
          if (document.querySelector(".option")) break;
          await sleep(120);
        }
      }
      for (let i = 0; i < 80; i++) {
        if (document.querySelectorAll(".option").length >= 2) break;
        await sleep(120);
      }
      const firstLabel = document.querySelector(".option")?.innerText || "";
      if (!firstLabel) return { error: "demo0 未出现选项" };
      document.querySelector(".option").click();
      for (let i = 0; i < 80; i++) {
        if (document.querySelector(".scene") && !document.querySelector(".writing")) break;
        await sleep(120);
      }
      await sleep(300);
      const countNodes = () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open("forkpage");
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("books", "readonly");
            const all = tx.objectStore("books").getAll();
            all.onsuccess = () => {
              const b = all.result.find((x) => x.title === "零点回程");
              resolve(b ? b.nodes.length : -1);
            };
            all.onerror = () => reject(all.error);
          };
        });
      const n1 = await countNodes();
      // 回退一步
      document.querySelector(".backStep")?.click();
      for (let i = 0; i < 50; i++) {
        if (document.querySelectorAll(".option").length >= 2) break;
        await sleep(100);
      }
      await sleep(200);
      // 再次点击同一个首选项（此时父节点 next[0] 已固化）。
      const same = [...document.querySelectorAll(".option")].find(
        (o) => o.innerText === firstLabel,
      );
      (same || document.querySelector(".option")).click();
      await sleep(700);
      const n2 = await countNodes();
      const out = {
        firstLabel: firstLabel.slice(0, 30),
        n1,
        n2,
        noDuplicate: n1 === n2 && n1 > 0,
        tipsCardRemoved: !document.querySelector(".card.tips"),
      };
      if (!out.noDuplicate) return { error: "回退重选后节点数发生增长，选项固化可能失效", ...out };
      if (!out.tipsCardRemoved) return { error: "书本内旧教程卡片仍然存在", ...out };
      return out;
    }),
  );
  await shot("06-persist");

  // S7 天明回归：打开即有 >=3 个预制选项与主线标签。
  await run("s7_tianming_regression", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      document.querySelector('.rhead button[aria-label="返回书架"]')?.click();
      for (let i = 0; i < 50; i++) {
        if (document.querySelector(".shelf .book")) break;
        await sleep(100);
      }
      const card = [...document.querySelectorAll(".shelf .book")].find((c) =>
        c.innerText.includes("请活到天明时分"),
      );
      card.querySelector(".bookMain").click();
      for (let i = 0; i < 80; i++) {
        if (document.querySelectorAll(".option").length >= 3) break;
        await sleep(120);
      }
      await sleep(300);
      return {
        options: document.querySelectorAll(".option").length,
        canonTag: document.querySelector(".laneTag.canon")?.textContent || null,
        tabs: [...document.querySelectorAll(".rtabs button")].map((b) => b.innerText.trim()),
      };
    }),
  );
  await shot("07-tianming");

  // S8 应用主题：切青瓷书灯 → dataset/localStorage/主视觉同步；
  // 刷新后主题持久且教程不再自动弹；最后切回经典绯红默认。
  await run("s8_theme_celadon_preview", async () => {
    const switched = await evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      document.querySelector('.rhead button[aria-label="返回书架"]')?.click();
      for (let i = 0; i < 50; i++) {
        if (document.querySelector("header .themePick select")) break;
        await sleep(100);
      }
      const select = document.querySelector("header .themePick select");
      if (!select) return { error: "主页头部缺少主题选择器" };
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        "value",
      ).set;
      setter.call(select, "celadon");
      select.dispatchEvent(new Event("change", { bubbles: true }));
      for (let i = 0; i < 30; i++) {
        if (document.documentElement.dataset.appTheme === "celadon") break;
        await sleep(80);
      }
      // 按钮/阴影有 0.16s 的颜色过渡，等过渡结束再让步骤外截图，避免抓到半红半青的中间帧。
      await sleep(480);
      return {
        dataset: document.documentElement.dataset.appTheme,
        stored: localStorage.getItem("fork-app-theme"),
        art: document.querySelector("img.art")?.getAttribute("src") || null,
        options: [...select.options].map((o) => o.value),
      };
    });
    if (switched?.error) return switched;
    await shot("10-theme-celadon");

    // 延迟触发刷新，避免 evaluate 因执行上下文销毁而 reject。
    await ev("setTimeout(() => location.reload(), 80)");
    await sleep(5200);

    const afterReload = await evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 60; i++) {
        if (document.querySelector("header .themePick select")) break;
        await sleep(120);
      }
      return {
        dataset: document.documentElement.dataset.appTheme,
        stored: localStorage.getItem("fork-app-theme"),
        art: document.querySelector("img.art")?.getAttribute("src") || null,
        tutorialAutoOpened: !!document.querySelector(".tutorialPanel"),
        selectValue: document.querySelector("header .themePick select")?.value,
      };
    });
    if (afterReload?.error) return afterReload;

    const backToFork = await evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const select = document.querySelector("header .themePick select");
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        "value",
      ).set;
      setter.call(select, "fork");
      select.dispatchEvent(new Event("change", { bubbles: true }));
      for (let i = 0; i < 30; i++) {
        if (document.documentElement.dataset.appTheme === "fork") break;
        await sleep(80);
      }
      return {
        dataset: document.documentElement.dataset.appTheme,
        stored: localStorage.getItem("fork-app-theme"),
        art: document.querySelector("img.art")?.getAttribute("src") || null,
      };
    });

    const ok =
      switched.dataset === "celadon" &&
      switched.stored === "celadon" &&
      switched.art?.includes("story-celadon.svg") &&
      afterReload.dataset === "celadon" &&
      afterReload.stored === "celadon" &&
      afterReload.art?.includes("story-celadon.svg") &&
      afterReload.tutorialAutoOpened === false &&
      backToFork.dataset === "fork" &&
      backToFork.art?.includes("story.svg");
    if (!ok)
      return {
        error: "主题切换 / 刷新持久 / 教程不自动弹 / 切回绯红 断言失败",
        switched,
        afterReload,
        backToFork,
      };
    return { switched, afterReload, backToFork };
  });

  // S9 全文搜索 + 分支图谱：用当前场景中的中文词反查节点，
  // 点节点结果回到剧情；图谱渲染全部节点圆点，浮卡可跳回节点。
  await run("s9_search_and_graph", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const openDemo = () => {
        const card = [...document.querySelectorAll(".shelf .book")].find((c) =>
          c.querySelector("h3")?.textContent.includes("零点回程"),
        );
        if (!card) return false;
        card.querySelector(".bookMain").click();
        return true;
      };
      if (!document.querySelector(".rtabs")) openDemo();
      for (let i = 0; i < 80; i++) {
        if (document.querySelector(".rtabs")) break;
        await sleep(120);
      }
      // 先到剧情页取一个必定属于已加载节点的中文二字词。
      [...document.querySelectorAll(".rtabs button")]
        .find((b) => b.innerText.includes("剧情"))
        ?.click();
      await sleep(400);
      let sceneText = document.querySelector(".scene")?.textContent || "";
      if (!sceneText) {
        // 可能停在选项/结局页，尝试点第一个选项推进出场景。
        document.querySelector(".option")?.click();
        for (let i = 0; i < 60; i++) {
          sceneText = document.querySelector(".scene")?.textContent || "";
          if (sceneText) break;
          await sleep(120);
        }
      }
      const cjkRuns = sceneText.match(/[一-鿿]{4,}/g) || [];
      const run = cjkRuns.find((r) => r.length >= 4) || "";
      const keyword = run.slice(1, 3);
      if (!keyword) return { error: "无法从当前场景提取搜索关键词", sceneText: sceneText.slice(0, 80) };

      // 搜索 tab
      [...document.querySelectorAll(".rtabs button")]
        .find((b) => b.innerText.includes("搜索"))
        .click();
      await sleep(300);
      const input = document.querySelector(".searchBox input");
      if (!input) return { error: "搜索视图未挂载" };
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      ).set;
      setter.call(input, keyword);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await sleep(500);
      const hitCount = document.querySelectorAll(".searchView .hit").length;
      const markCount = document.querySelectorAll(".searchView mark").length;
      const nodeHitCount = document.querySelectorAll(
        ".searchView .hit .hitIcon.node",
      ).length;
      if (hitCount < 1 || markCount < 1 || nodeHitCount < 1)
        return { error: "搜索未命中当前节点", keyword, hitCount, markCount, nodeHitCount };

      // 点第一条节点结果 → 回到剧情页
      const nodeHit = [...document.querySelectorAll(".searchView .hit")].find((h) =>
        h.querySelector(".hitIcon.node"),
      );
      nodeHit.click();
      for (let i = 0; i < 40; i++) {
        if (!document.querySelector(".searchView")) break;
        await sleep(100);
      }
      await sleep(300);
      const backToPlay =
        !document.querySelector(".searchView") &&
        !!document.querySelector(".scene, .option, .ending");

      // 体验书的 Book.nodes 只保存玩家实际走过的节点（固定剧本树在 demo chunk 内，
      // 运行时以 point 回指），s6 只走出「根 → 首选项子节点」两个节点。
      // 这里再人为长出一条小分叉：在当前子节点下选首个选项生成孙节点，回退两层到根，
      // 再改选第二个选项生成兄弟节点，使图谱呈现 4 节点 / 3 条父子边的真实分叉树。
      const countNodes = () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open("forkpage");
          req.onerror = () => reject(req.error);
          req.onsuccess = () => {
            const db = req.result;
            const tx = db.transaction("books", "readonly");
            const all = tx.objectStore("books").getAll();
            all.onsuccess = () => {
              const bk = all.result.find((x) => x.id === "demo0");
              resolve(bk ? bk.nodes.length : -1);
            };
            all.onerror = () => reject(all.error);
          };
        });
      const waitCount = async (want, tries = 60) => {
        for (let i = 0; i < tries; i++) {
          if ((await countNodes()) >= want) return true;
          await sleep(120);
        }
        return false;
      };
      const waitOptions = async (min = 1, tries = 60) => {
        for (let i = 0; i < tries; i++) {
          if (document.querySelectorAll(".option").length >= min) return true;
          await sleep(120);
        }
        return false;
      };

      const beforeCount = await countNodes();
      let branched = false;
      if (document.querySelector(".option")) {
        // 1) 当前子节点下选第一个选项 → 新增孙节点
        document.querySelector(".option").click();
        await waitCount(beforeCount + 1);
        await sleep(200);
        // 2) 回退两层：孙 → 子 → 根
        document.querySelector(".backStep")?.click();
        await waitOptions(1);
        document.querySelector(".backStep")?.click();
        await waitOptions(2);
        await sleep(200);
        // 3) 根节点改选第二个选项 → 新增兄弟节点，形成分叉
        const rootOpts = [...document.querySelectorAll(".option")];
        if (rootOpts[1]) {
          rootOpts[1].click();
          branched = await waitCount(beforeCount + 2);
          await sleep(300);
        }
      }
      const finalCount = await countNodes();

      // 图谱 tab：图谱节点数必须与存档节点一一对应（GraphView 不过滤节点）。
      [...document.querySelectorAll(".rtabs button")]
        .find((b) => b.innerText.includes("图谱"))
        .click();
      for (let i = 0; i < 40; i++) {
        if (document.querySelector(".graphSvg .nodeDot")) break;
        await sleep(120);
      }
      await sleep(500);
      const dotCount = document.querySelectorAll(".graphSvg .nodeDot").length;
      const edgeCount = document.querySelectorAll(
        ".graphSvg .edgeSolid, .graphSvg .edgeDash",
      ).length;
      const tabCount = document.querySelectorAll(".rtabs button").length;
      if (tabCount !== 7)
        return { error: "Reader tab 数量应为 7（剧情/原文/搜索/篇章/时间线/图谱/图鉴）", tabCount };
      if (dotCount < 2 || dotCount !== finalCount)
        return { error: "图谱节点数与 IndexedDB 存档不一致", keyword, dotCount, finalCount, edgeCount };
      if (branched && (dotCount < 4 || edgeCount < 3))
        return { error: "构造分叉后图谱节点/边数量异常", dotCount, edgeCount, finalCount };

      // 点当前节点（无则第一个）→ 浮卡出现
      const target =
        document.querySelector(".gNode.current") ||
        document.querySelector(".gNode");
      target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await sleep(300);
      const card = document.querySelector(".graphCard");
      const cardText = card?.textContent || "";
      const hasJump = [...(card?.querySelectorAll("button") || [])].some((b) =>
        b.innerText.includes("回到此节点"),
      );
      if (!card || !hasJump)
        return { error: "节点浮卡或跳回按钮缺失", dotCount, cardText: cardText.slice(0, 120) };

      // 浮卡跳回
      [...card.querySelectorAll("button")]
        .find((b) => b.innerText.includes("回到此节点"))
        .click();
      for (let i = 0; i < 40; i++) {
        if (!document.querySelector(".graphView")) break;
        await sleep(100);
      }
      const jumpedBack =
        !document.querySelector(".graphView") &&
        !!document.querySelector(".scene, .option, .ending");

      // 重新打开图谱并停留在该视图，让步骤后的 11-graph 截图拍到分叉树。
      [...document.querySelectorAll(".rtabs button")]
        .find((b) => b.innerText.includes("图谱"))
        ?.click();
      for (let i = 0; i < 40; i++) {
        if (document.querySelector(".graphSvg .nodeDot")) break;
        await sleep(120);
      }
      await sleep(400);
      return {
        keyword,
        hitCount,
        markCount,
        nodeHitCount,
        backToPlay,
        beforeCount,
        finalCount,
        branched,
        dotCount,
        edgeCount,
        tabCount,
        cardShown: true,
        jumpedBack,
      };
    }),
  );
  await shot("11-graph");

  // S10 流式开关 + 用量图表/CSV 入口：全新 profile 无真实请求，
  // 因此 14 根零值柱照常渲染、CSV 按钮存在但禁用。
  await run("s10_usage_stream_ui", () =>
    evFn(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      document.querySelector('.rhead button[aria-label="返回书架"]')?.click();
      for (let i = 0; i < 50; i++) {
        if ([...document.querySelectorAll("header button")].some((b) => b.innerText.includes("API 设置")))
          break;
        await sleep(100);
      }
      [...document.querySelectorAll("header button")]
        .find((b) => b.innerText.includes("API 设置"))
        .click();
      for (let i = 0; i < 40; i++) {
        if (document.querySelector('[role="dialog"][aria-label="API 设置"]')) break;
        await sleep(100);
      }
      const dlg = document.querySelector('[role="dialog"][aria-label="API 设置"]');
      if (!dlg) return { error: "设置对话框未打开" };
      const streamLabel = [...dlg.querySelectorAll("label")].find((l) =>
        l.innerText.includes("流式输出"),
      );
      const streamCb = streamLabel?.querySelector('input[type="checkbox"]');
      if (!streamCb) return { error: "缺少流式输出复选框" };
      const defaultChecked = streamCb.checked;
      streamCb.click();
      await sleep(60);
      const toggledOff = !streamCb.checked;
      streamCb.click();
      await sleep(60);
      const toggledOn = streamCb.checked;
      const barCount = dlg.querySelectorAll(".usageChart .uCol").length;
      const csvBtn = [...dlg.querySelectorAll("button")].find((b) =>
        b.innerText.includes("导出 CSV"),
      );
      const bookRows = dlg.querySelectorAll(".usageBooks .uBookRow").length;
      dlg.querySelector(".usageChart")?.scrollIntoView({ block: "center" });
      await sleep(300);
      return {
        defaultChecked,
        toggledOff,
        toggledOn,
        barCount,
        csvExists: !!csvBtn,
        csvDisabled: csvBtn?.disabled ?? null,
        bookRows,
      };
    }),
  );
  await shot("12-usage-stream");

  report.ok =
    Object.values(report.steps).every((s) => s.ok) &&
    report.consoleErrors.length === 0;
} catch (e) {
  report.fatal = e instanceof Error ? e.stack || e.message : String(e);
} finally {
  writeFileSync(REPORT, JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        fatal: report.fatal,
        steps: Object.fromEntries(
          Object.entries(report.steps).map(([k, v]) => [
            k,
            v.ok ? "PASS" : "FAIL: " + v.error,
          ]),
        ),
        consoleErrors: report.consoleErrors,
        report: REPORT,
        shots: SHOT_DIR,
      },
      null,
      2,
    ),
  );
  cleanup();
  // 给子进程一点退出时间，避免 Windows 下句柄残留。
  setTimeout(() => process.exit(report.ok ? 0 : 2), 300);
}
}

main();
