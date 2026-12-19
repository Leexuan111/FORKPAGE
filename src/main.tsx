import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import Dexie from "dexie";
import { z } from "zod";
import { Loader2, X } from "lucide-react";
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
    }),
  ),
});
function restore(raw: string): Book {
  const parsed = backupSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) throw Error("备份格式不正确");
  const b = parsed.data,
    seen = new Set<string>();
  for (const n of b.nodes) {
    if (
      !b.arcs[n.arc] ||
      seen.has(n.id) ||
      (n.parent && !seen.has(n.parent)) ||
      n.stats.length !== b.rules.length
    )
      throw Error("节点数据不完整");
    seen.add(n.id);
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
      // 内置书以随版本烘焙的完整结构为准；旧存档里的游玩节点与当前位置保留，
      // 并补上固定的零 token 开场节点（时间线中可随时跳回）。
      for (const bk of builtinBooks) {
        const ex = stored.find((b) => b.id === bk.id);
        if (!ex) continue;
        const hasSeed = ex.nodes.some((n) => n.id === bk.current);
        // 旧试玩节点的属性条数若与烘焙数值不一致，保留节点但把入口切回零 token 开场。
        const currentNode = ex.nodes.find((n) => n.id === ex.current);
        const currentOk =
          !!currentNode && currentNode.stats.length === bk.rules.length;
        const upgraded: Book = {
          ...ex,
          arcs: bk.arcs,
          roles: bk.roles,
          rules: bk.rules,
          prepared: ex.chapters.length || bk.prepared,
          nodes: hasSeed ? ex.nodes : [...bk.nodes, ...ex.nodes],
          current: currentOk ? currentNode!.id : bk.current,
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
      return saved
        ? { ...d, nodes: saved.nodes, current: saved.current }
        : d;
    }),
    ...builtinBooks.filter((d) => !books.some((b) => b.id === d.id)),
  ];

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
          books={shelfBooks}
          open={open}
          settings={settings}
          upload={upload}
          write={() => setStudio("new")}
          restore={() => json.current?.click()}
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
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
