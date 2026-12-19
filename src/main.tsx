import { useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import Dexie from "dexie";
import { z } from "zod";
import { X } from "lucide-react";
import { Home } from "./Home";
import Reader from "./Reader";
import Studio from "./Studio";
import { demos } from "./demo";
import { test } from "./ai";
import type { Book, Config, Run, Save } from "./types";
import "./style.css";

const db = new Dexie("forkpage");
db.version(1).stores({ books: "id, updated" });
const table = db.table<Book, string>("books");
const str = z.string(),
  num = z.number().int().nonnegative();
const backup = z.object({
  title: str.min(1),
  source: z.enum(["体验", "导入", "原创"]),
  current: str.optional(),
  chapters: z.array(z.object({ title: str, text: str })).min(1),
  arcs: z.array(z.object({ title: str, start: num, summary: str })).min(1),
  roles: str.array(),
  rules: z.array(
    z.object({ name: str, max: num, initial: num, description: str }),
  ),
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
    }),
  ),
});
function restore(raw: string): Book {
  const parsed = backup.safeParse(JSON.parse(raw));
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
  const controller = useRef<AbortController | null>(null);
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
    run(async () => {
      setBooks(await table.orderBy("updated").reverse().toArray());
    });
  }, []);
  const save: Save = async (b) => {
    const next = { ...b, updated: Math.max(Date.now(), b.updated + 1) };
    await db.transaction("rw", table, async () => {
      const old = await table.get(b.id);
      if (old && old.updated !== b.updated)
        throw Error("其他页面已修改进度，请刷新后继续。");
      await table.put(next);
    });
    setBooks((prev) => [next, ...prev.filter((x) => x.id !== b.id)]);
    select(next);
    setStudio(undefined);
  };
  const settings = () => edit({ ...config });
  const shared = { run, save, config, settings };
  const upload = () => txt.current?.click();
  return (
    <>
      <Home
        books={[
          ...books,
          ...demos.filter((d) => !books.some((b) => b.id === d.id)),
        ]}
        open={select}
        settings={settings}
        upload={upload}
        write={() => setStudio("new")}
        restore={() => json.current?.click()}
      />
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
      {book && (
        <Dialog title={book.title} close={() => select(undefined)}>
          <Reader key={book.id} book={book} {...shared} />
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
        <Dialog title="处理中">
          <div className="between">
            正在处理，请勿刷新页面…
            <button onClick={() => controller.current?.abort()}>
              取消请求
            </button>
          </div>
        </Dialog>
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
