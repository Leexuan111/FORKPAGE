import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import Dexie from "dexie";
import { z } from "zod";
import { CheckCircle2, Loader2, Trash2, X } from "lucide-react";
import { Home } from "./Home";
import Reader from "./Reader";
import Studio from "./Studio";
import { demos } from "./demo";
import { builtinBooks } from "./builtin";
import { parseChapters } from "./parse";
import { prepareNext, test } from "./ai";
import type { Book, Config, Run, Save } from "./types";
import "./style.css";

const db = new Dexie("forkpage");
db.version(1).stores({ books: "id, updated" });
const table = db.table<Book, string>("books");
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
    (b.source === "体验" && !demos.some((d) => d.title === b.title))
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
const defaults: Config = {
  url: "https://api.openai.com/v1",
  key: "",
  format: "Chat",
  full: false,
  model: "",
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
  // 书架管理：待确认删除的书、重命名目标、轻提示，以及被移除默认书的本地墓碑。
  const [confirmDel, setConfirmDel] = useState<Book[] | null>(null);
  const [renaming, setRenaming] = useState<Book | null>(null);
  const [nameDraft, setNameDraft] = useState("");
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
      // 内置书以随版本烘焙的完整预制分支树为准：同 id 的烘焙节点按新版本覆盖
      // （拿到最新的 next 路由与文案），玩家生成的 AI/自定义支线节点全部保留。
      // 树版本升级或当前节点失效时，把入口重置到烘焙根节点，保证可即时开玩。
      for (const bk of builtinBooks) {
        const ex = stored.find((b) => b.id === bk.id);
        if (!ex) continue;
        const oldVersion = ex.treeVersion ?? 0;
        const bakedIds = new Set(bk.nodes.map((n) => n.id));
        const mergedNodes = [
          ...bk.nodes,
          ...ex.nodes.filter((n) => !bakedIds.has(n.id)),
        ];
        const currentExists = mergedNodes.some((n) => n.id === ex.current);
        const upgraded: Book = {
          ...ex,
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

  const settings = () => edit({ ...config });

  /** 确认弹窗中执行删除：清掉 IndexedDB 记录，并对静态默认书写墓碑防止复活。 */
  async function deleteBooks(list: Book[]) {
    if (!list.length) return;
    const ids = list.map((b) => b.id);
    await table.bulkDelete(ids);
    setBooks((prev) => prev.filter((b) => !ids.includes(b.id)));
    const staticIds = list
      .filter(
        (b) =>
          demos.some((d) => d.id === b.id) ||
          builtinBooks.some((d) => d.id === b.id),
      )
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

  async function open(b: Book) {
    select(b);
    if (!b.builtin || b.chapters.length) return;
    await run(async (signal) => {
      const response = await fetch(b.builtin!);
      if (!response.ok) throw new Error("内置小说文件缺失，请改用导入 TXT。");
      const chapters = parseChapters(await response.text());
      if (signal.aborted) return;
      if (!chapters.length) throw new Error("内置小说没有可读章节。");
      const loaded = { ...b, chapters, prepared: chapters.length };
      select(loaded);
      await save(loaded);
    });
  }

  function startPrep() {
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

  function stopPrep() {
    prepCtrl.current?.abort();
    prepCtrl.current = null;
    setPrep(null);
  }

  const shared = { run, save, config, settings };
  const upload = () => txt.current?.click();
  // 书架去重：体验书与内置书始终以静态版本为准，本地存档只用于恢复其游玩进度。
  const shelfBooks: Book[] = [
    // 普通书与已迁移的内置书直接用本地存档；体验书存档合并回静态剧本以避免重复卡片。
    ...books.filter((b) => !demos.some((d) => d.id === b.id)),
    ...demos.map((d) => {
      const saved = books.find((b) => b.id === d.id);
      // 标题允许玩家重命名；节点与进度以本地存档为准，其余静态字段跟随剧本。
      return saved
        ? {
            ...d,
            title: saved.title || d.title,
            nodes: saved.nodes,
            current: saved.current,
          }
        : d;
    }),
    ...builtinBooks.filter((d) => !books.some((b) => b.id === d.id)),
  ];
  // 用户在书架管理中移除的默认书通过 localStorage 墓碑隐藏，直到显式恢复。
  const visibleShelf = shelfBooks.filter((b) => !hiddenIds.includes(b.id));

  return (
    <>
      {book ? (
        <Reader
          key={book.id}
          book={book}
          {...shared}
          back={() => select(undefined)}
          prep={prep}
          startPrep={startPrep}
          stopPrep={stopPrep}
        />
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
        />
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
          <Studio file={studio === "new" ? undefined : studio} {...shared} />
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
                  demos.some((d) => d.id === b.id) ||
                  builtinBooks.some((d) => d.id === b.id);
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
      {toast && (
        <div className="toast ok">
          <CheckCircle2 size={16} />
          {toast}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
