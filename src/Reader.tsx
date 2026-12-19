import { useRef, useState } from "react";
import {
  ArrowLeft,
  BookMarked,
  Clock3,
  Download,
  Loader2,
  RotateCcw,
  ScrollText,
  Sparkles,
  Square,
  Skull,
  Wand2,
} from "lucide-react";
import { turn } from "./ai";
import { demoTurn } from "./demo";
import type { Book, Config, Run, Save, Step } from "./types";

type Props = {
  book: Book;
  config: Config;
  save: Save;
  run: Run;
  settings: () => void;
  back: () => void;
  prep: { id: string; done: number; total: number } | null;
  startPrep: () => void;
  stopPrep: () => void;
};

function Generating({ label }: { label: string }) {
  return (
    <div className="writing">
      <div className="writingHead">
        <Loader2 className="spin" size={18} />
        {label}
        <span className="dots">
          <i />
          <i />
          <i />
        </span>
      </div>
      <div className="skeleton" style={{ width: "88%" }} />
      <div className="skeleton" style={{ width: "96%" }} />
      <div className="skeleton" style={{ width: "72%" }} />
      <div className="skeleton" style={{ width: "90%" }} />
    </div>
  );
}

function StatBars({
  book,
  stats,
  compact,
}: {
  book: Book;
  stats: number[];
  compact?: boolean;
}) {
  return (
    <div className={compact ? "statList compact" : "statList"}>
      {book.rules.map((rule, i) => {
        const value = stats[i] ?? rule.initial;
        const ratio = Math.max(0, Math.min(1, value / rule.max));
        return (
          <div className="stat" key={i} title={rule.description}>
            <div className="statTop">
              <span>{rule.name}</span>
              <b>
                {value}
                <small> / {rule.max}</small>
              </b>
            </div>
            <div className="meter">
              <i
                className={ratio <= 0.25 ? "low" : ratio <= 0.5 ? "mid" : ""}
                style={{ width: `${ratio * 100}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function Reader({
  book: b,
  config,
  save,
  run,
  settings,
  back,
  prep,
  startPrep,
  stopPrep,
}: Props) {
  const demo = b.source === "体验";
  const p = b.nodes.find((n) => n.id === b.current);
  const prepared = b.prepared ?? (b.roles.length ? b.chapters.length : 0);
  const remain = Math.max(0, b.chapters.length - prepared);
  const activePrep = prep?.id === b.id ? prep : null;
  const [view, setView] = useState<"play" | "read" | "info" | "history">(
    p ? "play" : "info",
  );
  const [chapter, setChapter] = useState(0);
  const [input, setInput] = useState("");
  const [role, setRole] = useState(b.roles[0] ?? "");
  const [pending, setPending] = useState(false);
  const scrollBox = useRef<HTMLDivElement>(null);
  const index = new Map(b.nodes.map((n, i) => [n.id, i + 1]));
  const currentArc = p ? b.arcs[p.arc] : undefined;
  const nextArc = p ? b.arcs[p.arc + 1] : undefined;

  function jump(node: Step) {
    run(async () => {
      await save({ ...b, current: node.id });
      setView("play");
      setInput("");
      scrollBox.current?.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  async function advance(action: string, parent?: Step) {
    if (!demo && !config.key) return settings();
    if (!demo && !b.roles.length) return;
    const arc = parent ? parent.arc + Number(parent.end === "clear") : 0;
    const player = parent?.role || role || b.roles[0];
    if (!demo && !b.arcs[arc]) return;
    setPending(true);
    try {
      await run(async (signal) => {
        const result = demo
          ? demoTurn(b, parent, action)
          : await turn(config, b, player, arc, parent, action, signal);
        if (signal.aborted) return;
        const node: Step = {
          ...result,
          role: player,
          arc: demo ? (result.arc ?? 0) : arc,
          id: crypto.randomUUID(),
          parent: parent?.id,
          action,
        };
        await save({ ...b, nodes: [...b.nodes, node], current: node.id });
        setInput("");
        setView("play");
        scrollBox.current?.scrollTo({ top: 0, behavior: "smooth" });
      });
    } finally {
      setPending(false);
    }
  }

  function backup() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(b)], { type: "application/json" }),
    );
    a.download = b.title + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const trail: Step[] = [];
  for (let node = p; node?.parent && trail.length < 2; ) {
    node = b.nodes.find((n) => n.id === node?.parent);
    if (node) trail.unshift(node);
  }

  return (
    <div className="reader">
      <header className="rhead">
        <button className="ghost" onClick={back} aria-label="返回书架">
          <ArrowLeft />
          <span>书架</span>
        </button>
        <div className="rtitle">
          <small>
            {demo ? "离线体验 · 固定剧本" : b.source}
            {b.arcs.length ? ` · ${b.arcs.length} 篇` : ""}
          </small>
          <h1>{b.title}</h1>
        </div>
        <nav className="rtabs">
          {(
            [
              ["play", "剧情", BookMarked],
              ["read", "原文", ScrollText],
              ["info", "篇章", Sparkles],
              ["history", "时间线", Clock3],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              className={view === id ? "active" : ""}
              onClick={() => setView(id)}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </nav>
      </header>

      {(activePrep || (remain > 0 && b.roles.length > 0)) && (
        <div className="prepbar">
          {activePrep ? (
            <>
              <Loader2 className="spin" size={16} />
              <span>
                正在解析第 {(b.arcs.at(-1)?.start ?? 0) + 1} 篇 · {activePrep.done}/
                {activePrep.total} 章
              </span>
              <div className="prepMeter">
                <i
                  style={{
                    width: `${(activePrep.done / activePrep.total) * 100}%`,
                  }}
                />
              </div>
              <small>已完成的部分现在就能游玩</small>
              <button className="ghost" onClick={stopPrep}>
                <Square size={14} />
                暂停
              </button>
            </>
          ) : (
            <>
              <span>
                还有 {remain} 章未解析，继续补齐后续篇章即可解锁。
              </span>
              <button className="ghost" onClick={startPrep}>
                <Wand2 size={15} />
                继续解析
              </button>
            </>
          )}
        </div>
      )}

      <div className="rgrid">
        <main className="rcol" ref={scrollBox}>
          {view === "play" && (
            <>
              {!p && (
                <div className="emptyCard">
                  <Wand2 size={34} />
                  <h2>故事还没有开始</h2>
                  <p>
                    {b.roles.length
                      ? "选择要扮演的角色，从第一篇进入故事。"
                      : b.chapters.length
                        ? "先用 AI 解析这篇小说，生成角色、属性与篇章。"
                        : "内置小说尚未载入。"}
                  </p>
                  <div className="row">
                    {!b.roles.length ? (
                      <button className="red" onClick={() => setView("info")}>
                        前往篇章设置
                      </button>
                    ) : (
                      <button className="red" onClick={() => advance("进入故事")}>
                        {pending ? "正在开场…" : "开始游玩"}
                      </button>
                    )}
                    <button className="light" onClick={() => setView("read")}>
                      先读原文
                    </button>
                  </div>
                </div>
              )}
              {p && (
                <div className="sceneWrap" key={p.id}>
                  <div className="sceneMeta">
                    <span className="pill">{currentArc?.title}</span>
                    <span>{p.role}</span>
                    <span className="muted">节点 #{index.get(p.id)}</span>
                    <span className="saved">已自动保存</span>
                  </div>
                  {trail.map((node) => (
                    <p className="past" key={node.id}>
                      {node.scene}
                    </p>
                  ))}
                  <article className="scene">{p.scene}</article>

                  {pending ? (
                    <Generating label="正在书写你的选择带来的后果" />
                  ) : p.end === "play" ? (
                    <>
                      <div className="options">
                        {p.options.map((option, i) => (
                          <button
                            className="option"
                            key={i}
                            style={{ animationDelay: `${i * 70}ms` }}
                            onClick={() => advance(option, p)}
                          >
                            <span className="no">
                              {String(i + 1).padStart(2, "0")}
                            </span>
                            <span>{option}</span>
                          </button>
                        ))}
                      </div>
                      {!demo && (
                        <form
                          className="freeAction"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (input.trim()) advance(input.trim(), p);
                          }}
                        >
                          <input
                            placeholder="不想选？写下你自己的行动…"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                          />
                          <button className="red" disabled={!input.trim()}>
                            执行
                          </button>
                        </form>
                      )}
                    </>
                  ) : p.end === "dead" ? (
                    <div className="ending dead">
                      <Skull />
                      <div>
                        <h2>这条路线到此为止</h2>
                        <p>
                          角色已经死亡，但这个结局会被保留。你可以回到任意节点，
                          换一个选择继续。
                        </p>
                      </div>
                      {p.parent && (
                        <button
                          className="light"
                          onClick={() =>
                            jump(b.nodes.find((n) => n.id === p.parent)!)
                          }
                        >
                          <RotateCcw size={16} />
                          回到上一个节点
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="ending">
                      <Sparkles />
                      <div>
                        <h2>本篇结局</h2>
                        <p>这一篇已经落定，它的结果会成为下一篇的起点。</p>
                      </div>
                      {nextArc ? (
                        <button
                          className="red"
                          onClick={() => advance("继承结局，进入下一篇", p)}
                        >
                          继承结局，进入「{nextArc.title}」
                        </button>
                      ) : remain > 0 ? (
                        <button className="light" onClick={startPrep}>
                          {activePrep ? "正在准备后续篇章…" : "继续解析后续篇章"}
                        </button>
                      ) : demo ? (
                        <small>体验剧本到此结束，可在时间线里尝试其他分支。</small>
                      ) : (
                        <small>全书完。打开时间线，可以探索其他结局。</small>
                      )}
                    </div>
                  )}
                  {p.parent && !pending && (
                    <button
                      className="ghost backStep"
                      onClick={() =>
                        jump(b.nodes.find((n) => n.id === p.parent)!)
                      }
                    >
                      <RotateCcw size={15} />
                      回溯一步
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {view === "read" && (
            <div className="readView">
              <div className="readHead">
                <select
                  value={chapter}
                  onChange={(e) => setChapter(Number(e.target.value))}
                >
                  {b.chapters.map((c, i) => (
                    <option value={i} key={i}>
                      {i + 1} · {c.title}
                    </option>
                  ))}
                </select>
                <div className="row">
                  <button
                    className="light"
                    disabled={!chapter}
                    onClick={() => setChapter(chapter - 1)}
                  >
                    上一章
                  </button>
                  <button
                    className="light"
                    disabled={chapter >= b.chapters.length - 1}
                    onClick={() => setChapter(chapter + 1)}
                  >
                    下一章
                  </button>
                </div>
              </div>
              {b.chapters[chapter] ? (
                <article className="chapterText" key={chapter}>
                  {b.chapters[chapter].text}
                </article>
              ) : (
                <p className="muted">内置小说还没有载入。</p>
              )}
            </div>
          )}

          {view === "info" && (
            <div className="infoView">
              <section className="card">
                <div className="cardHead">
                  <h3>篇章</h3>
                  <small>
                    {b.arcs.length} 篇 ·{" "}
                    {b.chapters.length
                      ? `已解析 ${Math.min(prepared, b.chapters.length)}/${b.chapters.length} 章`
                      : "正文载入中…"}
                  </small>
                </div>
                {b.arcs.length ? (
                  b.arcs.map((arc, i) => (
                    <button
                      className="arc"
                      key={i}
                      onClick={() => {
                        setChapter(arc.start);
                        setView("read");
                      }}
                    >
                      <span className="arcNo">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <div>
                        <b>{arc.title}</b>
                        <small>
                          第 {arc.start + 1} –{" "}
                          {b.arcs[i + 1]?.start ?? prepared} 章
                        </small>
                        {arc.summary && <p>{arc.summary}</p>}
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="muted">还没有篇章，解析后会出现在这里。</p>
                )}
              </section>

              <section className="card">
                <h3>{b.roles.length ? "开始游玩" : "解析这本书"}</h3>
                {b.roles.length ? (
                  <>
                    <label>
                      扮演角色
                      <select
                        value={role || b.roles[0]}
                        onChange={(e) => setRole(e.target.value)}
                      >
                        {b.roles.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </label>
                    <div className="row">
                      <button
                        className="red"
                        onClick={() => advance("进入故事")}
                        disabled={pending}
                      >
                        {p ? "开始一条新路线" : "开始游玩"}
                      </button>
                      <button className="light" onClick={settings}>
                        模型 · {config.model || "未配置"}
                      </button>
                    </div>
                    <small>
                      旧进度不会丢失：新路线会作为独立分支保存在时间线里。
                    </small>
                  </>
                ) : (
                  <>
                    <p className="muted">
                      {b.chapters.length
                        ? `共 ${b.chapters.length} 章。AI 会分批阅读原文，先完成第一篇就能开始游玩，其余篇章在后台继续解析。`
                        : "小说正文还没有载入。"}
                    </p>
                    <div className="row">
                      <button
                        className="red"
                        disabled={!b.chapters.length || !!activePrep}
                        onClick={config.key ? startPrep : settings}
                      >
                        {activePrep
                          ? "正在解析…"
                          : config.key
                            ? "开始分批解析"
                            : "先配置 API"}
                      </button>
                      <button className="light" onClick={settings}>
                        模型 · {config.model || "未配置"}
                      </button>
                    </div>
                    <small>
                      每批约 1.8 万字符，按原文估算会产生模型用量；随时可以暂停，
                      下次继续。
                    </small>
                  </>
                )}
              </section>

              <section className="card">
                <div className="cardHead">
                  <h3>备份</h3>
                </div>
                <div className="row">
                  <button className="light" onClick={backup}>
                    <Download size={16} />
                    导出这本书
                  </button>
                  <small>包含正文、篇章、全部分支与当前进度，不含密钥。</small>
                </div>
              </section>
            </div>
          )}

          {view === "history" && (
            <div className="historyView">
              <p className="muted">
                点击任意节点回到当时的现场。从旧节点重新行动会保留两条路线。
              </p>
              {b.nodes.length ? (
                <div className="timeline">
                  {b.nodes.map((node, i) => (
                    <button
                      key={node.id}
                      className={node.id === p?.id ? "on" : ""}
                      onClick={() => jump(node)}
                    >
                      <span className="tn">
                        #{index.get(node.id)}
                        {node.parent ? ` ← #${index.get(node.parent)}` : ""}
                      </span>
                      <span>{node.action}</span>
                      <small>
                        第 {node.arc + 1} 篇 · {node.role}
                        {node.end === "dead"
                          ? " · 死亡"
                          : node.end === "clear"
                            ? " · 结局"
                            : ""}
                      </small>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="muted">还没有任何行动记录。</p>
              )}
            </div>
          )}
        </main>

        <aside className="rside">
          <div className="card">
            <div className="cardHead">
              <h3>状态</h3>
              <small>{p ? p.role : role || "未选择角色"}</small>
            </div>
            {b.rules.length ? (
              <StatBars
                book={b}
                stats={p?.stats ?? b.rules.map((r) => r.initial)}
              />
            ) : (
              <p className="muted">解析后会生成这本书专属的数值。</p>
            )}
          </div>
          {p && (
            <div className="card">
              <div className="cardHead">
                <h3>当前篇章</h3>
                <small>第 {p.arc + 1} 篇</small>
              </div>
              <b>{currentArc?.title}</b>
              {currentArc?.summary && (
                <p className="muted">{currentArc.summary}</p>
              )}
            </div>
          )}
          <div className="card tips">
            <h3>怎么玩</h3>
            <p>选择会改变数值与人物关系，危险行动前会有提示。</p>
            <p>想换一种结局，从时间线回到任意节点即可。</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
