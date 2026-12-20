// 岔页 FORKPAGE —— Electron 便携版主进程
// 设计：Vite 产物是 ES Module，file:// 直接加载会被 CORS 拦截，
// 因此在 127.0.0.1 仅本机访问的极简静态服务器托管 dist/。
// 端口优先固定为 PREFERRED_PORT（被占用时顺序回退并把最终端口记入
// userData/server-port.txt，下次优先复用），保证源（协议+主机+端口）稳定，
// IndexedDB / localStorage / Service Worker 才能跨重启保留。
// 127.0.0.1 属于安全上下文，上述能力均可正常工作。
const { app, BrowserWindow, shell, Menu } = require("electron");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const DIST_DIR = path.join(__dirname, "..", "dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".wasm": "application/wasm",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
};

function sendFile(res, filePath, pathname = "") {
  const ext = path.extname(filePath).toLowerCase();
  // 仅 /assets/ 下带内容哈希的构建产物可永久强缓存（文件名即版本）；
  // 其余资源（HTML、sw.js、根目录 SVG/PNG 等可能随版本变化的文件）
  // 一律 no-cache 重新校验，避免升级 exe 后被旧的本机 HTTP 缓存卡住。
  const cacheControl = pathname.startsWith("/assets/")
    ? "public, max-age=31536000, immutable"
    : "no-cache";
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Cache-Control": cacheControl
  });
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Internal Server Error");
  });
  stream.pipe(res);
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);
    const filePath = path.normalize(path.join(DIST_DIR, pathname));
    // 防目录穿越
    if (!filePath.startsWith(DIST_DIR + path.sep) && filePath !== DIST_DIR) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }
    if (pathname !== "/" && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      sendFile(res, filePath, pathname);
      return;
    }
    // 其余路径回退到应用外壳（纯前端单页）
    sendFile(res, path.join(DIST_DIR, "index.html"), "/index.html");
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Bad Request");
  }
});

let mainWindow = null;

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#121115",
    title: "岔页 FORKPAGE",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  // 外链交给系统浏览器，不在应用内开窗
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  // 应用内只允许停留在本机静态服务，意外的跨域跳转转外部浏览器
  mainWindow.webContents.on("will-navigate", (event, url) => {
    let target;
    try {
      target = new URL(url);
    } catch {
      return;
    }
    if (target.host !== `127.0.0.1:${port}`) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

// 固定首选端口；若被其他软件占用，则在小范围内顺序回退。
const PREFERRED_PORT = 47831;
const PORT_FILE = path.join(app.getPath("userData"), "server-port.txt");

function candidatePorts() {
  const ports = [];
  try {
    const saved = parseInt(fs.readFileSync(PORT_FILE, "utf8").trim(), 10);
    if (Number.isInteger(saved) && saved > 1024 && saved < 65536) ports.push(saved);
  } catch {
    // 首次运行没有端口记录
  }
  ports.push(PREFERRED_PORT);
  for (let p = PREFERRED_PORT + 1; p <= PREFERRED_PORT + 20; p++) ports.push(p);
  return [...new Set(ports)];
}

function listenOn(port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
}

async function listenStable() {
  let lastError = null;
  for (const port of candidatePorts()) {
    try {
      await listenOn(port);
      try {
        fs.writeFileSync(PORT_FILE, String(port));
      } catch {
        // 端口记录写不进去不影响本次运行
      }
      return port;
    } catch (err) {
      lastError = err;
      if (!err || err.code !== "EADDRINUSE") throw err;
    }
  }
  throw lastError || new Error("no available local port");
}

// 便携版重复双击时只聚焦已有窗口
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
      const { dialog } = require("electron");
      dialog.showErrorBox(
        "找不到构建产物",
        "未找到 dist/index.html。请先运行 npm run build 再启动。"
      );
      app.quit();
      return;
    }
    try {
      const port = await listenStable();
      createWindow(port);
    } catch (err) {
      const { dialog } = require("electron");
      dialog.showErrorBox(
        "本地服务启动失败",
        `无法在本机端口启动服务：${(err && err.message) || err}`
      );
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    server.close();
    app.quit();
  });
}
