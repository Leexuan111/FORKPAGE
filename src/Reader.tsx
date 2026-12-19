import { useState } from "react";
import { analyze, turn } from "./ai";
import { demoTurn } from "./demo";
import type { Book, Config, Run, Save, Step } from "./types";

export default function Reader({
  book: b,
  config,
  save,
  run,
  settings,
}: {
  book: Book;
  config: Config;
  save: Save;
  run: Run;
  settings: () => void;
}) {
  const p = b.nodes.find((n) => n.id === b.current);
  const [view, setView] = useState(p ? "play" : "info");
  const [chapter, setChapter] = useState(0);
  const [input, setInput] = useState("");
  const [role, setRole] = useState(b.roles[0]);
  const demo = b.source === "体验";
  const index = new Map(b.nodes.map((n, i) => [n.id, i + 1]));
  function jump(node: Step) {
    run(async () => {
      await save({ ...b, current: node.id });
      setInput("");
      setView("play");
    });
  }
  function advance(action: string, parent?: Step) {
    if (!demo && !config.key) return settings();
    const arc = parent ? parent.arc + Number(parent.end === "clear") : 0;
    const player = parent?.role || role || b.roles[0];
    run(async (signal) => {
      const result = demo
        ? demoTurn(b, parent, action)
        : await turn(config, b, player, arc, parent, action, signal);
      if (signal.aborted) return;
      const node: Step = {
        ...result,
        role: player,
        arc,
        id: crypto.randomUUID(),
        parent: parent?.id,
        action,
      };
      await save({ ...b, nodes: [...b.nodes, node], current: node.id });
      setInput("");
      setView("play");
    });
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
  return (
    <div className="stack">
      <div className="row">
        {Object.entries({
          info: "书籍详情",
          read: "阅读原文",
          play: "当前剧情",
          history: "时间线",
        }).map(
          ([v, label]) =>
            (p || !["play", "history"].includes(v)) && (
              <button
                key={v}
                className={view === v ? "red" : "light"}
                onClick={() => setView(v)}
              >
                {label}
              </button>
            ),
        )}
      </div>
      {view === "info" && (
        <>
          <div className="between">
            <b>
              {demo ? "离线体验 · 固定选项" : b.source}　/　{b.chapters.length}{" "}
              章
            </b>
            <button className="light" onClick={backup}>
              导出备份
            </button>
          </div>
          {b.arcs.map((a, i) => (
            <button
              className="choice light"
              key={i}
              onClick={() => {
                setChapter(a.start);
                setView("read");
              }}
            >
              第 {i + 1} 篇　{a.title}　·　第 {a.start + 1} –{" "}
              {b.arcs[i + 1]?.start ?? b.chapters.length} 章
            </button>
          ))}
          {!b.roles.length ? (
            <>
              <p>
                AI 将分批读取小说，划分篇章并生成角色和属性。会产生模型用量。
              </p>
              <button
                className="red"
                onClick={() =>
                  config.key
                    ? run(async (s) => {
                        const plan = await analyze(config, b.chapters, s);
                        if (!s.aborted) await save({ ...b, ...plan });
                      })
                    : settings()
                }
              >
                {config.key ? "分析全书" : "先配置 API"}
              </button>
            </>
          ) : (
            <>
              <label>
                扮演角色
                <select
                  value={role ?? b.roles[0]}
                  onChange={(e) => setRole(e.target.value)}
                >
                  {b.roles.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              </label>
              <button className="red" onClick={() => advance("进入故事")}>
                {p ? "开始新路线（保留旧进度）" : "开始游玩"}
              </button>
            </>
          )}
          {!demo && (
            <button className="light" onClick={settings}>
              模型设置 · {config.model || "未配置"}
            </button>
          )}
        </>
      )}
      {view === "read" && (
        <>
          <select
            value={chapter}
            onChange={(e) => setChapter(Number(e.target.value))}
          >
            {b.chapters.map((c, i) => (
              <option value={i} key={i}>
                {c.title}
              </option>
            ))}
          </select>
          <article className="reading" key={chapter}>
            {b.chapters[chapter].text}
          </article>
          <div className="between">
            <button disabled={!chapter} onClick={() => setChapter(chapter - 1)}>
              上一章
            </button>
            <button
              disabled={chapter === b.chapters.length - 1}
              onClick={() => setChapter(chapter + 1)}
            >
              下一章
            </button>
          </div>
        </>
      )}
      {view === "play" && p && (
        <>
          <div className="between">
            <h3>
              {p.role}　/　{b.arcs[p.arc].title}
            </h3>
            <small>节点 #{index.get(p.id)} · 已自动保存</small>
          </div>
          <div className="row">
            {b.rules.map((r, i) => (
              <div className="stats" key={i} title={r.description}>
                {r.name}　{p.stats[i]} / {r.max}
                <progress value={p.stats[i]} max={r.max} />
              </div>
            ))}
          </div>
          <article key={p.id} className="reading">
            {p.scene}
          </article>
          {p.end === "play" ? (
            <>
              {p.options.map((o, i) => (
                <button
                  className="choice"
                  key={i}
                  onClick={() => advance(o, p)}
                >
                  <span className="accent">0{i + 1}</span> {o}
                </button>
              ))}
              {!demo && (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (input.trim()) advance(input.trim(), p);
                  }}
                >
                  <input
                    placeholder="或写下自己的行动…"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                  />
                  <button className="red" disabled={!input.trim()}>
                    执行行动
                  </button>
                </form>
              )}
            </>
          ) : p.end === "dead" ? (
            <h3 className="accent">角色死亡 · 本条路线结束</h3>
          ) : b.arcs[p.arc + 1] ? (
            <button
              className="red"
              onClick={() => advance("继承结局，进入下一篇", p)}
            >
              继承结局，进入「{b.arcs[p.arc + 1].title}」
            </button>
          ) : (
            <h3>全书完 · 可从时间线探索其他结局</h3>
          )}
          {p.parent && (
            <button
              className="light"
              onClick={() => jump(b.nodes.find((n) => n.id === p.parent)!)}
            >
              回溯至上一节点
            </button>
          )}
        </>
      )}
      {view === "history" && (
        <>
          <small>点击节点恢复现场，从旧节点重新行动将保留两条路线。</small>
          <div className="timeline">
            {b.nodes.map((n, i) => (
              <button
                key={n.id}
                className={n === p ? "red" : "light"}
                onClick={() => jump(n)}
              >
                {n.parent ? `#${index.get(n.parent)} → ` : ""}#{i + 1}　{n.role}{" "}
                · 第 {n.arc + 1} 篇　{n.action}{" "}
                {n.end === "dead"
                  ? "（死亡）"
                  : n.end === "clear"
                    ? "（结局）"
                    : ""}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
