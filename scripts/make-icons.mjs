/**
 * 用本机无头 Chrome 把内联 SVG 标识渲染成 PWA 所需 PNG：
 *   public/icon-192.png            192×192  any
 *   public/icon-512.png            512×512  any
 *   public/icon-maskable-512.png   512×512  maskable（标识收进 80% 安全区，满铺底色）
 *   public/apple-touch-icon.png    180×180  iOS 主屏幕（不透明）
 *
 * 用法：node scripts/make-icons.mjs
 * Chrome 路径可用 CHROME_BIN 覆盖（与 e2e.mjs 相同的探测顺序）。
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(root, "public");
const workDir = join(root, "node_modules", ".cache", "icons");
mkdirSync(workDir, { recursive: true });

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    join(
      os.homedir(),
      "AppData",
      "Local",
      "Google",
      "Chrome",
      "Application",
      "chrome.exe",
    ),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

/** 品牌标识：粗描边书页 + 绯红岔路（与应用的红黑漫画风一致）。 */
function markSvg(safe) {
  // maskable / apple 会被系统裁成各种形状，整体收进 80% 安全区。
  const group = safe
    ? `<g transform="translate(51.2 51.2) scale(0.8)">`
    : `<g>`;
  return `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
    <rect width="512" height="512" fill="#f8f5eb"/>
    ${group}
      <rect x="112" y="88" width="320" height="372" fill="#ed0936"/>
      <rect x="96" y="70" width="320" height="372" fill="#fffdf7" stroke="#121115" stroke-width="18"/>
      <path d="M350 70 L416 136 L350 136 Z" fill="#e8e5dc" stroke="#121115" stroke-width="18" stroke-linejoin="round"/>
      <rect x="140" y="112" width="150" height="20" fill="#121115"/>
      <rect x="140" y="146" width="196" height="12" fill="#121115" opacity="0.35"/>
      <rect x="140" y="168" width="168" height="12" fill="#121115" opacity="0.35"/>
      <path d="M256 392 V286" fill="none" stroke="#121115" stroke-width="22" stroke-linecap="round"/>
      <path d="M256 290 C256 250 226 244 198 216" fill="none" stroke="#ed0936" stroke-width="22" stroke-linecap="round"/>
      <path d="M256 290 C256 250 286 244 314 216" fill="none" stroke="#ed0936" stroke-width="22" stroke-linecap="round"/>
      <circle cx="256" cy="398" r="18" fill="#121115"/>
      <circle cx="194" cy="210" r="23" fill="#ed0936" stroke="#121115" stroke-width="12"/>
      <circle cx="318" cy="210" r="23" fill="#ed0936" stroke="#121115" stroke-width="12"/>
    </g>
  </svg>`;
}

function htmlFile(size, safe) {
  const html = `<!doctype html><html><head><meta charset="utf-8">
<style>
  html,body{margin:0;padding:0;width:${size}px;height:${size}px;overflow:hidden;background:#f8f5eb;}
  svg{display:block;width:${size}px;height:${size}px;}
</style></head><body>${markSvg(safe)}</body></html>`;
  const file = join(workDir, `icon-${size}-${safe ? "safe" : "full"}.html`);
  writeFileSync(file, html, "utf8");
  return file;
}

function render(chrome, { out, size, safe }) {
  const html = htmlFile(size, safe);
  const userData = join(workDir, `chrome-prof-${size}-${safe ? "safe" : "full"}`);
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    `--window-size=${size},${size}`,
    `--user-data-dir=${userData}`,
    `--screenshot=${out}`,
    new URL(`file:///${html.replace(/\\/g, "/")}`).href,
  ];
  const r = spawnSync(chrome, args, { encoding: "utf8", timeout: 60000 });
  if (r.status !== 0 || !existsSync(out)) {
    throw new Error(
      `渲染失败 ${out}\nstdout: ${r.stdout}\nstderr: ${r.stderr}`,
    );
  }
  console.log("generated", out);
}

const chrome = findChrome();
if (!chrome) {
  console.error(
    "未找到 Chrome/Chromium，请设置 CHROME_BIN 后重试（SVG 图标仍可正常使用）。",
  );
  process.exit(1);
}
console.log("using chrome:", chrome);

const targets = [
  { out: join(publicDir, "icon-192.png"), size: 192, safe: false },
  { out: join(publicDir, "icon-512.png"), size: 512, safe: false },
  { out: join(publicDir, "icon-maskable-512.png"), size: 512, safe: true },
  { out: join(publicDir, "apple-touch-icon.png"), size: 180, safe: true },
];
for (const t of targets) render(chrome, t);
console.log("ALL_ICONS_DONE");
