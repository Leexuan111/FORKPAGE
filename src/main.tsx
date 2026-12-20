import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import { CheckCircle2, Download, Loader2, Trash2, X } from "lucide-react";
import { Home } from "./Home";
import Tutorial, { TUTORIAL_SEEN_KEY } from "./Tutorial";
import { applyTheme, loadTheme, setTheme, type AppThemeId } from "./theme";
import { ErrorBoundary } from "./ErrorBoundary";
import { DEMO_IDS, DEMO_TITLES, demoCatalog } from "./demo/catalog";
import { BUILTIN_IDS, builtinMetas } from "./builtin";
import { parseChapters } from "./parse";
import { prepareNext, test } from "./ai";
import { db, table } from "./db";
import {
  buildUsageCsv,
  clearUsage,
  getAllUsage,
  getUsageByBook,
  getUsageDaily,
  getUsageSummary,
  type BookUsageRow,
  type DailyUsage,
  type UsageSummary,
} from "./usage";
import type { Book, Config, Run, Save } from "./types";
import "./style.css";

// 体积较大的视图按需加载，拆出首屏主 chunk；Reader 内还会再动态加载体验剧本数据。
const Reader = lazy(() => import("./Reader"));
const Studio = lazy(() => import("./Studio"));
const Editor = lazy(() => import("./Editor"));

const str = z.string(),
  num = z.number().int().nonnegative();
const backupSchema = z.object({
  title: str.min(1),
  source: z.enum(["体验", "导入", "原创"]),
  current: str.optional(),
  chapters: z.array(z.object({ title: str, text: str })).min(1),
  arcs: z.array(z.object({ title: str, start: num, summary: str })).min(1),
  roles: str.array(),
  rules: z.array(
    z.object({ name: str, max: num, initial: num, description: str }),
  ),
  prepared: num.optional(),
  cover: z.number().int().min(0).max(9).optional(),
  nodes: z.array(
    z.object({
      id: str,
      parent: str.optional(),
      action: str,
      role: str,
      arc: num,
      scene: str,
      options: str.array(),
      stats: num.array(),
      memory: str,
      end: z.enum(["dead", "play", "clear"]),
      point: str.optional(),
      next: z.array(z.string().nullable()).optional(),
      actionNext: z.record(z.string(), z.string()).optional(),
      lane: str.optional(),
      baked: z.boolean().optional(),
    }),
  ),
  treeVersion: num.optional(),
});
function restore(raw: string): Book {
  const parsed = backupSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw Error("备份格式不正确");
  const b = parsed.data,
    seen = new Set<string>(b.nodes.map((n) => n.id));
  if (seen.size !== b.nodes.length) throw Error("节点数据不完整");
  for (const n of b.nodes) {
    if (
      !b.arcs[n.arc] ||
      (n.parent && !seen.has(n.parent)) ||
      n.stats.length !== b.rules.length
    )
      throw Error("节点数据不完整");
  }
  if (
    (b.current && !seen.has(b.current)) ||
    b.arcs.some((a) => !b.chapters[a.start]) ||
    (b.source === "体验" && !DEMO_TITLES.has(b.title))
  )
    throw Error("书籍数据不完整");
  return { ...b, id: crypto.randomUUID(), updated: 0 };
}
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="mask">
      <section
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="bar between">
          <b>{title}</b>
          {close && (
            <button aria-label="关闭" onClick={close}>
              <X />
            </button>
          )}
        </div>
        <div className="inside">{children}</div>
      </section>
    </div>
  );
}
/** 懒加载视图（Reader/Editor/Studio 的独立 chunk）加载中的全屏占位。 */
function RouteLoading({ label = "正在打开…" }: { label?: string }) {
  return (
    <div className="routeLoading" role="status" aria-live="polite">
      <Loader2 className="spin" size={26} />
      <b>{label}</b>
    </div>
  );
}
const defaults: Config = {
  url: "https://api.openai.com/v1",
  key: "",
  format: "Chat",
  full: false,
  model: "",
  stream: true,
};
const preparedOf = (b: Book) =>
  b.prepared ?? (b.roles.length ? b.chapters.length : 0);

function App() {
  const [books, setBooks] = useState<Book[]>([]),
    [book, select] = useState<Book>(),
    [studio, setStudio] = useState<File | "new">();
  const [config, configure] = useState<Config>(() => ({
    ...defaults,
    ...JSON.parse(localStorage.getItem("fork-model") || "{}"),
    key: "",
  }));
  const [draft, edit] = useState<Config>(),
    [msg, notify] = useState(""),
    [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [daily, setDaily] = useState<DailyUsage[] | null>(null);
  const [byBook, setByBook] = useState<BookUsageRow[] | null>(null);
  // 书架管理：待确认删除的书、重命名目标、轻提示，以及被移除默认书的本地墓碑。
  const [confirmDel, setConfirmDel] = useState<Book[] | null>(null);
  const [renaming, setRenaming] = useState<Book | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [urlOpen, setUrlOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  // 打开书本时异步装入体验书/内置书完整数据的短暂水合态：期间遮罩 Reader，
  // 避免用户在目录空桩上点「开始游玩」把仅含一两个节点的书保存覆盖完整剧本。
  const [hydrating, setHydrating] = useState(false);
  // 使用教程：仅首次进入（本机没有已读标记）自动弹出，之后由主页右上角入口手动打开。
  const [tutorialOpen, setTutorialOpen] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(TUTORIAL_SEEN_KEY);
    } catch {
      return true;
    }
  });
  // 应用级配色主题：默认经典绯红，可在主页头部切换为青瓷书灯（选择持久化）。
  const [appTheme, setAppTheme] = useState<AppThemeId>(() => loadTheme());
  const changeTheme = (id: AppThemeId) => {
    setAppTheme(id);
    setTheme(id);
  };
  const closeTutorial = () => {
    setTutorialOpen(false);
    try {
      localStorage.setItem(TUTORIAL_SEEN_KEY, String(Date.now()));
    } catch {
      /* 隐私模式等场景忽略 */
    }
  };
  const [toast, setToast] = useState("");
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("fork-hidden") || "[]");
      return Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  const [prep, setPrep] = useState<{
    id: string;
    done: number;
    total: number;
  } | null>(null);
  const controller = useRef<AbortController | null>(null),
    prepCtrl = useRef<AbortController | null>(null);
  const txt = useRef<HTMLInputElement>(null),
    json = useRef<HTMLInputElement>(null);

  const run: Run = async (job) => {
    if (controller.current) return;
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    try {
      await job(c.signal);
    } catch (e) {
      if (!c.signal.aborted)
        notify(e instanceof Error ? e.message : "操作失败，请重试");
    } finally {
      controller.current = null;
      setBusy(false);
    }
  };

  useEffect(() => {
    (async () => {
      const stored = await table.orderBy("updated").reverse().toArray();
      let next = stored;
      // 内置书的烘焙分支树在独立异步 chunk：仅当本机已有内置书存档、需要合并升级时才加载。
      // 合并语义不变：同 id 烘焙节点按新版本覆盖（拿到最新 next 路由与文案），
      // 玩家生成的 AI/自定义支线节点全部保留；树版本升级或当前节点失效时重置到烘焙根节点。
      const ownedBuiltins = builtinMetas.filter((bk) =>
        stored.some((b) => b.id === bk.id),
      );
      if (ownedBuiltins.length) {
        const { loadBuiltinBook } = await import("./builtinFull");
        for (const meta of ownedBuiltins) {
          const bk = loadBuiltinBook(meta.id);
          const ex = stored.find((b) => b.id === bk.id)!;
          const oldVersion = ex.treeVersion ?? 0;
          const bakedIds = new Set(bk.nodes.map((n) => n.id));
          const mergedNodes = [
            ...bk.nodes,
            ...ex.nodes.filter((n) => !bakedIds.has(n.id)),
          ];
          const currentExists = mergedNodes.some((n) => n.id === ex.current);
          const upgraded: Book = {
            ...ex,
            cover: ex.cover ?? bk.cover,
            arcs: bk.arcs,
            roles: bk.roles,
            rules: bk.rules,
            prepared: ex.chapters.length || bk.prepared,
            nodes: mergedNodes,
            treeVersion: bk.treeVersion,
            current:
              oldVersion < (bk.treeVersion ?? 1) || !currentExists
                ? bk.current
                : ex.current,
          };
          await table.put(upgraded);
          next = next.map((b) => (b.id === bk.id ? upgraded : b));
        }
      }
      setBooks(next);
    })();
  }, []);

  const save: Save = async (b) => {
    const value = await db.transaction("rw", table, async () => {
      const old = await table.get(b.id);
      let next = b;
      if (old && old.updated !== b.updated) {
        // 游玩与后台解析可能同时写入：合并节点，保留解析进度靠前的一方。
        const ids = new Set(b.nodes.map((n) => n.id));
        next = {
          ...b,
          nodes: [...b.nodes, ...old.nodes.filter((n) => !ids.has(n.id))],
          arcs:
            preparedOf(b) >= preparedOf(old) || !old.arcs.length
              ? b.arcs
              : old.arcs,
          prepared: Math.max(preparedOf(b), preparedOf(old)),
        };
      }
      const merged = {
        ...next,
        updated: Math.max(Date.now(), old?.updated ?? 0, b.updated + 1),
      };
      await table.put(merged);
      return merged;
    });
    setBooks((prev) => [value, ...prev.filter((x) => x.id !== b.id)]);
    select((cur) => (cur?.id === value.id ? value : cur));
    setStudio(undefined);
    return value;
  };

  const refreshUsage = async () => {
    const [summary, days, booksUsage] = await Promise.all([
      getUsageSummary(),
      getUsageDaily(14),
      getUsageByBook(),
    ]);
    setUsage(summary);
    setDaily(days);
    setByBook(booksUsage);
  };

  const settings = () => {
    edit({ ...config });
    void refreshUsage();
  };

  /** 导出全部用量记录为带 BOM 的 CSV（空数据时按钮禁用，这里再兜底一次）。 */
  const exportUsageCsv = async () => {
    const rows = await getAllUsage();
    if (!rows.length) return;
    const url = URL.createObjectURL(
      new Blob([buildUsageCsv(rows)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    a.href = url;
    a.download = `forkpage-usage-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(
      d.getDate(),
    )}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  /** 确认弹窗中执行删除：清掉 IndexedDB 记录，并对静态默认书写墓碑防止复活。 */
  async function deleteBooks(list: Book[]) {
    if (!list.length) return;
    const ids = list.map((b) => b.id);
    await table.bulkDelete(ids);
    setBooks((prev) => prev.filter((b) => !ids.includes(b.id)));
    const staticIds = list
      .filter((b) => DEMO_IDS.includes(b.id) || BUILTIN_IDS.includes(b.id))
      .map((b) => b.id);
    if (staticIds.length) {
      const next = [...new Set([...hiddenIds, ...staticIds])];
      setHiddenIds(next);
      localStorage.setItem("fork-hidden", JSON.stringify(next));
    }
    setConfirmDel(null);
    setToast(`已删除 ${list.length} 本书及其本机游玩记录`);
  }

  function restoreDefaults() {
    setHiddenIds([]);
    localStorage.removeItem("fork-hidden");
    setToast("已恢复全部默认书籍");
  }

  function openRename(b: Book) {
    setRenaming(b);
    setNameDraft(b.title);
  }

  async function submitRename() {
    const title = nameDraft.trim();
    if (!renaming || !title) return;
    await save({ ...renaming, title });
    setRenaming(null);
    setToast("书名已更新");
  }

  /** 从 URL 拉取 forkpage JSON 备份并走与本地恢复相同的校验入库。 */
  async function importFromUrl() {
    const url = urlDraft.trim();
    if (!url) return;
    await run(async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`下载失败：HTTP ${res.status}`);
        const text = await res.text();
        const recovered = restore(text);
        await save(recovered);
        setUrlOpen(false);
        setUrlDraft("");
        setToast(`已导入《${recovered.title}》`);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError")
          throw new Error("下载超时（20 秒），请检查链接或网络");
        if (e instanceof TypeError)
          throw new Error("无法读取该链接：请确认地址可公开访问且允许跨域（CORS）");
        throw e;
      } finally {
        clearTimeout(timer);
      }
    });
  }

  async function open(b: Book) {
    // 先进入 Reader（懒加载 chunk 期间显示全屏加载态），完整数据随后补全。
    select(b);
    let target = b;
    // 目录轻桩缺少完整元信息/烘焙树时，需要异步拉取独立 chunk 水合；
    // 水合期间用遮罩锁住 Reader，防止在空桩上触发游玩/保存。
    const needDemoHydrate =
      DEMO_IDS.includes(b.id) && (!b.chapters.length || !b.roles.length);
    const needBuiltinTree = BUILTIN_IDS.includes(b.id) && !b.nodes.length;
    if (needDemoHydrate || needBuiltinTree) setHydrating(true);
    try {
      // 体验书：章节正文、角色、规则、篇章等完整元信息在独立异步 chunk，打开时才加载。
      // 注意体验书的 Book.nodes 只保存玩家「实际走过」的节点（demoTurn 运行时用
      // point 回指 chunk 内的固定剧本树），静态 Book 的 nodes 恒为空数组；
      // 因此水合时必须原样保留本机 nodes/current，绝不能用空数组覆盖游玩进度。
      if (needDemoHydrate) {
        const { demos } = await import("./demo");
        const full = demos.find((d) => d.id === b.id);
        if (full) {
          target = {
            ...full,
            title: b.title || full.title,
            nodes: b.nodes,
            current: b.current || full.current,
          };
        }
      }
      // 内置书：先按需加载烘焙分支树（独立 chunk），再走本地 TXT 章节读取/解析。
      if (needBuiltinTree) {
        const { loadBuiltinBook } = await import("./builtinFull");
        const full = loadBuiltinBook(b.id);
        target = {
          ...full,
          title: b.title || full.title,
          chapters: b.chapters,
          prepared: b.prepared,
        };
      }
      if (target !== b) select(target);
    } finally {
      if (needDemoHydrate || needBuiltinTree) setHydrating(false);
    }
    if (!target.builtin || target.chapters.length) return;
    await run(async (signal) => {
      const response = await fetch(target.builtin!);
      if (!response.ok) throw new Error("内置小说文件缺失，请改用导入 TXT。");
      const chapters = parseChapters(await response.text());
      if (signal.aborted) return;
      if (!chapters.length) throw new Error("内置小说没有可读章节。");
      const loaded = { ...target, chapters, prepared: chapters.length };
      select(loaded);
      await save(loaded);
    });
  }

  /**
   * 分批解析。once=true 时只跑一批（懒解析：先解析第一篇，玩到边界再续，最省额度）；
   * once=false 时连续解析到全书完成。
   */
  function runPrep(once: boolean) {
    if (!book || prepCtrl.current) return;
    if (!config.key) return settings();
    const c = new AbortController();
    prepCtrl.current = c;
    (async () => {
      let cur = book;
      try {
        while (preparedOf(cur) < cur.chapters.length) {
          if (c.signal.aborted) break;
          setPrep({
            id: cur.id,
            done: preparedOf(cur),
            total: cur.chapters.length,
          });
          const latest = await table.get(cur.id);
          if (latest) cur = latest;
          const start = preparedOf(cur);
          const result = await prepareNext(config, cur, c.signal);
          if (c.signal.aborted) break;
          const last = cur.arcs.at(-1);
          const arcs =
            start === 0
              ? [{ start: 0, title: result.title, summary: result.summary }]
              : last && result.merge
                ? cur.arcs
                    .slice(0, -1)
                    .concat({ ...last, summary: result.summary })
                : [
                    ...cur.arcs,
                    { start, title: result.title, summary: result.summary },
                  ];
          const next: Book = {
            ...cur,
            arcs,
            roles: start === 0 ? result.roles : cur.roles,
            rules: start === 0 ? result.rules : cur.rules,
            prepared: result.end,
          };
          cur = await save(next);
          setPrep({
            id: cur.id,
            done: result.end,
            total: cur.chapters.length,
          });
          if (once) break;
        }
      } catch (e) {
        if (!c.signal.aborted)
          notify(e instanceof Error ? e.message : "解析中断，可稍后继续");
      } finally {
        prepCtrl.current = null;
        setPrep(null);
      }
    })();
  }

  const startPrep = () => runPrep(false);
  const prepOne = () => runPrep(true);

  function stopPrep() {
    prepCtrl.current?.abort();
    prepCtrl.current = null;
    setPrep(null);
  }

  const shared = { run, save, config, settings };
  const upload = () => txt.current?.click();
  // 书架去重：体验书与内置书始终以静态版本为准，本地存档只用于恢复其游玩进度。
  const shelfBooks: Book[] = [
    // 普通书与已存档的默认书直接用本地存档；未游玩的体验书/内置书只挂轻量目录桩，
    // 完整剧本在 open() 时动态加载，避免首屏拉入长篇章节与数百节点数据。
    ...books.filter((b) => !DEMO_IDS.includes(b.id)),
    ...demoCatalog.map((d) => {
      const saved = books.find((b) => b.id === d.id);
      // 标题允许玩家重命名；完整静态字段在打开时与 ./demo 剧本合并。
      return saved ? { ...saved, arcs: d.arcs, title: saved.title || d.title } : d;
    }),
    ...builtinMetas.filter((d) => !books.some((b) => b.id === d.id)),
  ];
  // 用户在书架管理中移除的默认书通过 localStorage 墓碑隐藏，直到显式恢复。
  const visibleShelf = shelfBooks.filter((b) => !hiddenIds.includes(b.id));

  return (
    <>
      {book ? (
        <Suspense
          key={book.id}
          fallback={<RouteLoading label="正在翻开书本…" />}
        >
          <Reader
            book={book}
            {...shared}
            hydrating={hydrating}
            back={() => select(undefined)}
            prep={prep}
            startPrep={startPrep}
            prepOne={prepOne}
            stopPrep={stopPrep}
          />
        </Suspense>
      ) : (
        <Home
          books={visibleShelf}
          open={open}
          settings={settings}
          upload={upload}
          write={() => setStudio("new")}
          restore={() => json.current?.click()}
          savedIds={books.map((b) => b.id)}
          hiddenCount={hiddenIds.length}
          onDelete={(list) => list.length && setConfirmDel(list)}
          onRename={openRename}
          onRestoreDefaults={restoreDefaults}
          createScript={() => setEditorOpen(true)}
          importUrl={() => {
            setUrlDraft("");
            setUrlOpen(true);
          }}
          showTutorial={() => setTutorialOpen(true)}
          theme={appTheme}
          onThemeChange={changeTheme}
        />
      )}
      {tutorialOpen && <Tutorial onClose={closeTutorial} />}
      {editorOpen && (
        <Suspense fallback={<RouteLoading label="正在加载剧本编辑器…" />}>
          <Editor
            onClose={() => setEditorOpen(false)}
            onSave={async (b) => {
              await save(b);
              setEditorOpen(false);
              setToast(`剧本《${b.title}》已保存到书架`);
            }}
          />
        </Suspense>
      )}
      {prep && !book && (
        <div className="toast">
          <Loader2 className="spin" size={16} /> 正在解析 · {prep.done}/
          {prep.total} 章
          <button className="ghost" onClick={stopPrep}>
            暂停
          </button>
        </div>
      )}
      <input
        hidden
        ref={txt}
        type="file"
        accept=".txt,text/plain"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setStudio(f);
          e.target.value = "";
        }}
      />
      <input
        hidden
        ref={json}
        type="file"
        accept=".json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f)
            run(async (s) => {
              const recovered = restore(await f.text());
              if (!s.aborted) await save(recovered);
            });
          e.target.value = "";
        }}
      />
      {studio && (
        <Dialog
          title={studio === "new" ? "自由创作" : "导入 TXT"}
          close={() => setStudio(undefined)}
        >
          <Suspense
            fallback={
              <div className="dialogLoading">
                <Loader2 className="spin" size={18} /> 正在加载创作工具…
              </div>
            }
          >
            <Studio file={studio === "new" ? undefined : studio} {...shared} />
          </Suspense>
        </Dialog>
      )}
      {draft && (
        <Dialog title="API 设置" close={() => edit(undefined)}>
          <div className="stack">
            <label>
              API 格式
              <select
                value={draft.format}
                onChange={(e) => {
                  const format = e.target.value as Config["format"];
                  edit({
                    ...draft,
                    format,
                    url:
                      format === "Anthropic"
                        ? "https://api.anthropic.com/v1"
                        : defaults.url,
                    full: false,
                    key: "",
                  });
                }}
              >
                <option value="Chat">OpenAI Chat Completions</option>
                <option>Responses</option>
                <option>Anthropic</option>
              </select>
            </label>
            <label>
              请求地址
              <input
                value={draft.url}
                onChange={(e) => edit({ ...draft, url: e.target.value })}
              />
            </label>
            <label className="row">
              <input
                type="checkbox"
                checked={draft.full}
                onChange={(e) => edit({ ...draft, full: e.target.checked })}
              />
              使用完整 URL，不追加路径
            </label>
            <label>
              模型 ID
              <input
                placeholder="填写服务商提供的模型名称"
                value={draft.model}
                onChange={(e) => edit({ ...draft, model: e.target.value })}
              />
            </label>
            <label>
              API Key
              <input
                type="password"
                autoComplete="off"
                value={draft.key}
                onChange={(e) => edit({ ...draft, key: e.target.value })}
              />
            </label>
            <small>
              密钥仅用于当前页面，刷新后需重新输入。请确认地址可信；小说内容会直接发往该服务，需支持浏览器跨域请求。
            </small>

            <label className="row">
              <input
                type="checkbox"
                checked={draft.stream !== false}
                onChange={(e) => edit({ ...draft, stream: e.target.checked })}
              />
              流式输出：等待时实时显示已收到的正文片段（兼容三家协议；服务商不支持时自动回退普通模式）
            </label>

            <div className="settingsGroup">
              <b className="settingsTitle">省钱模式与用量预算</b>
              <label className="row">
                <input
                  type="checkbox"
                  checked={!!draft.economy}
                  onChange={(e) => edit({ ...draft, economy: e.target.checked })}
                />
                经济模式：每轮只检索 3 个章节节选、缩短记忆与输出上限，明显降低 token 消耗
              </label>
              <label>
                解析 / 创作专用模型 ID（可填更便宜的模型，留空则统一使用上方主模型）
                <input
                  placeholder="例如 mini / lite / flash 类模型"
                  value={draft.cheapModel ?? ""}
                  onChange={(e) =>
                    edit({ ...draft, cheapModel: e.target.value })
                  }
                />
              </label>
              <label>
                每日 token 上限（本机统计，0 或留空为不限制；达到后阻止新的模型请求）
                <input
                  type="number"
                  min={0}
                  step={1000}
                  placeholder="不限制"
                  value={draft.dailyTokenLimit ?? ""}
                  onChange={(e) =>
                    edit({
                      ...draft,
                      dailyTokenLimit:
                        e.target.value === ""
                          ? undefined
                          : Math.max(0, Math.floor(Number(e.target.value)) || 0),
                    })
                  }
                />
              </label>
              {usage && (
                <div className="usageBox">
                  <div className="usageGrid">
                    <div className="usageCell">
                      <b>{usage.today.toLocaleString()}</b>
                      <span>今日 token</span>
                    </div>
                    <div className="usageCell">
                      <b>{usage.week.toLocaleString()}</b>
                      <span>近 7 天</span>
                    </div>
                    <div className="usageCell">
                      <b>{usage.total.toLocaleString()}</b>
                      <span>累计 token</span>
                    </div>
                    <div className="usageCell">
                      <b>{usage.requests}</b>
                      <span>请求次数</span>
                    </div>
                  </div>
                  {daily &&
                    (() => {
                      const max = Math.max(1, ...daily.map((d) => d.total));
                      return (
                        <div
                          className="usageChart"
                          aria-label="近 14 天 token 用量"
                        >
                          {daily.map((d) => (
                            <div
                              className="uCol"
                              key={d.date}
                              title={`${d.date} · ${d.total.toLocaleString()} tokens · ${d.requests} 次请求`}
                            >
                              <span className="uVal">
                                {d.total >= 1000
                                  ? `${(d.total / 1000).toFixed(1)}k`
                                  : d.total || ""}
                              </span>
                              <div className="uTrack">
                                <i
                                  className="uBar"
                                  style={{
                                    height: `${d.total ? Math.max(4, Math.round((d.total / max) * 100)) : 0}%`,
                                  }}
                                />
                              </div>
                              <small>{d.label}</small>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  {byBook && byBook.length > 0 && (
                    <div className="usageBooks">
                      {byBook.slice(0, 5).map((row) => {
                        const title = row.bookId
                          ? books.find((x) => x.id === row.bookId)?.title
                          : "非书籍请求（测试 / 原创）";
                        const max = byBook[0]?.total || 1;
                        return (
                          <div className="uBookRow" key={row.bookId || "none"}>
                            <div className="uBookTop">
                              <b title={title ?? row.bookId}>
                                {title ?? "已删除或未知书籍"}
                              </b>
                              <span>
                                {row.total.toLocaleString()} · {row.requests} 次
                              </span>
                            </div>
                            <div className="uBookTrack">
                              <i
                                style={{
                                  width: `${Math.max(3, Math.round((row.total / max) * 100))}%`,
                                }}
                              />
                            </div>
                            {!title && row.bookId && (
                              <small className="muted uBookId">
                                {row.bookId.slice(0, 16)}
                              </small>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <small className="muted">
                    分类请求：游玩 {usage.byKind.turn} · 解析{" "}
                    {usage.byKind.prepare} · 创作 {usage.byKind.create} · 测试{" "}
                    {usage.byKind.test}（用量取自服务商响应，部分服务商不返回则记
                    0；统计仅存本机）
                  </small>
                  <div className="row usageActions">
                    <button
                      type="button"
                      className="ghost"
                      disabled={!usage.requests}
                      onClick={() => void exportUsageCsv()}
                    >
                      <Download size={15} /> 导出 CSV
                    </button>
                    <button
                      type="button"
                      className="ghost danger"
                      onClick={() =>
                        void clearUsage().then(() => void refreshUsage())
                      }
                    >
                      <Trash2 size={15} /> 清空用量统计
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="row">
              <button
                onClick={() =>
                  run(async (s) => {
                    await test(draft, s);
                    notify("模型连接成功");
                  })
                }
              >
                测试连接
              </button>
              <button
                className="red"
                onClick={() =>
                  run(async () => {
                    const { key, ...data } = draft;
                    localStorage.setItem("fork-model", JSON.stringify(data));
                    configure(draft);
                    edit(undefined);
                  })
                }
              >
                保存设置
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {busy && (
        <div className="toast">
          <Loader2 className="spin" size={16} /> 处理中…
          <button className="ghost" onClick={() => controller.current?.abort()}>
            取消
          </button>
        </div>
      )}
      {msg && (
        <Dialog title="提示" close={() => notify("")}>
          <p>{msg}</p>
        </Dialog>
      )}
      {confirmDel && (
        <Dialog title="删除书架书籍" close={() => setConfirmDel(null)}>
          <div className="stack">
            <p>
              即将从书架删除 <b>{confirmDel.length}</b> 本书：
            </p>
            <ul className="delList">
              {confirmDel.map((b) => {
                const isDefault =
                  DEMO_IDS.includes(b.id) || BUILTIN_IDS.includes(b.id);
                return (
                  <li key={b.id}>
                    <b>《{b.title}》</b>
                    <small>
                      {isDefault
                        ? "默认书籍：清除本机进度，之后可在「管理书架」中恢复"
                        : "清除正文、篇章、时间线与全部游玩记录"}
                    </small>
                  </li>
                );
              })}
            </ul>
            <p className="muted">
              此操作会删除本机浏览器中的存档，无法撤销；此前用「导出这本书」保存的
              JSON 备份文件不受影响。
            </p>
            <div className="row">
              <button
                className="red danger"
                onClick={() => void deleteBooks(confirmDel)}
              >
                <Trash2 size={16} />
                确认删除
              </button>
              <button className="light" onClick={() => setConfirmDel(null)}>
                取消
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {renaming && (
        <Dialog title="重命名书籍" close={() => setRenaming(null)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void submitRename();
            }}
          >
            <label>
              书名
              <input
                value={nameDraft}
                maxLength={40}
                autoFocus
                onChange={(e) => setNameDraft(e.target.value)}
              />
            </label>
            <div className="row">
              <button className="red" type="submit" disabled={!nameDraft.trim()}>
                保存
              </button>
              <button
                type="button"
                className="light"
                onClick={() => setRenaming(null)}
              >
                取消
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {urlOpen && (
        <Dialog title="从链接导入剧本 JSON" close={() => setUrlOpen(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void importFromUrl();
            }}
          >
            <label>
              剧本文件的公开直链（forkpage 导出的 .json）
              <input
                type="url"
                required
                autoFocus
                placeholder="https://example.com/my-story.json"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
              />
            </label>
            <small className="muted">
              链接需允许浏览器跨域访问（CORS）；导入内容会经过与本地恢复相同的完整性校验。
            </small>
            <div className="row">
              <button className="red" type="submit" disabled={!urlDraft.trim() || busy}>
                {busy ? "下载校验中…" : "导入"}
              </button>
              <button
                type="button"
                className="light"
                onClick={() => setUrlOpen(false)}
              >
                取消
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {toast && (
        <div className="toast ok">
          <CheckCircle2 size={16} />
          {toast}
        </div>
      )}
    </>
  );
}
// 与 index.html 内联引导脚本双保险：同步 <html data-app-theme> 与 theme-color。
applyTheme(loadTheme());

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);

// 生产环境注册离线外壳 Service Worker（开发环境不注册，避免缓存干扰 HMR）。
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* 离线外壳注册失败不影响应用本身 */
    });
  });
}
