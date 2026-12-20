import { useMemo, useState, type CSSProperties } from "react";
import {
  Copy,
  FileJson,
  Flag,
  ListTree,
  Plus,
  Save,
  Skull,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import type { Book, Rule, Step } from "./types";
import { nextCoverIndex } from "./cover";

/* =========================================================================
 * 岔页 FORKPAGE · 可视化分支剧本编辑器
 * 产物为纯预制分支树：每个 play 选项在 next[index] 给出目标节点 id，
 * 每个 clear 跨篇节点用 next[0] 给出下一篇入口 id，Reader 可零 API 游玩。
 * ========================================================================= */

export type EditorProps = {
  /** 可选：未来编辑既有书；首版入口只传 undefined（新建） */
  initial?: Book;
  onClose: () => void;
  onSave: (book: Book) => Promise<void> | void;
};

type Ending = Step["end"]; // "play" | "dead" | "clear"
type RuleDraft = Rule;
type ArcDraft = { title: string; summary: string };

type ChoiceDraft = {
  label: string;
  target: string;
  /** 与 rules 对齐的增量文本，仅作为编辑器内部元数据，不写入 Step */
  delta: string[];
};

type NodeDraft = {
  id: string;
  arc: number;
  scene: string;
  end: Ending;
  stats: number[];
  choices: ChoiceDraft[];
  /** end="clear" 时的下一篇入口节点 id，空串表示最终结局 */
  nextArc: string;
};

type Draft = {
  title: string;
  rolesText: string;
  rules: RuleDraft[];
  arcs: ArcDraft[];
  nodes: NodeDraft[];
  entryId: string;
  selectedId: string;
};

type Issue = { level: "error" | "warning"; text: string };

/* ------------------------------- 纯函数工具 ------------------------------- */

function clampNum(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function parseRoles(text: string): string[] {
  return text
    .split(/[,，、;；\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function genId(taken: Set<string>): string {
  let id = "";
  do {
    id = `n_${Math.random().toString(36).slice(2, 8)}`;
  } while (taken.has(id));
  return id;
}

function makeChoice(ruleCount: number): ChoiceDraft {
  return {
    label: "",
    target: "",
    delta: Array.from({ length: ruleCount }, () => ""),
  };
}

function defaultRules(): RuleDraft[] {
  return [
    { name: "生命", max: 100, initial: 80, description: "存活状态，归零进入死亡结局" },
    { name: "理智", max: 100, initial: 80, description: "面对异常事件时的精神稳定度" },
    { name: "线索", max: 100, initial: 0, description: "调查获得的关键线索数量" },
  ];
}

function makeNode(arc: number, rules: RuleDraft[], taken: Set<string>): NodeDraft {
  return {
    id: genId(taken),
    arc,
    scene: "",
    end: "play",
    stats: rules.map((r) => r.initial),
    choices: [makeChoice(rules.length), makeChoice(rules.length)],
    nextArc: "",
  };
}

function defaultDraft(): Draft {
  const rules = defaultRules();
  const arcs: ArcDraft[] = [{ title: "第一篇 · 序章", summary: "" }];
  const first = makeNode(0, rules, new Set<string>());
  return {
    title: "",
    rolesText: "主角",
    rules,
    arcs,
    nodes: [first],
    entryId: first.id,
    selectedId: first.id,
  };
}

/** 编辑既有书时的水合（首版入口不传 initial，此路径供后续使用） */
function draftFromBook(b: Book): Draft {
  const rules: RuleDraft[] = b.rules.length
    ? b.rules.map((r) => ({ ...r }))
    : defaultRules();
  const arcs: ArcDraft[] = b.arcs.length
    ? b.arcs.map((a) => ({ title: a.title, summary: a.summary ?? "" }))
    : [{ title: "第一篇 · 序章", summary: "" }];
  const nodes: NodeDraft[] = b.nodes.map((n) => {
    const arc = clampNum(n.arc ?? 0, 0, arcs.length - 1);
    const choiceSource =
      n.end === "play"
        ? Array.from({ length: Math.max(2, Math.min(4, n.options.length || 2)) }, (_, i) => ({
            label: n.options[i] ?? "",
            target: n.next?.[i] ?? "",
          }))
        : [];
    return {
      id: n.id,
      arc,
      scene: n.scene ?? "",
      end: n.end,
      stats: rules.map((r, i) => clampNum(n.stats?.[i] ?? r.initial, 0, r.max)),
      choices: Array.from({ length: Math.max(2, choiceSource.length || 2) }, (_, i) => ({
        label: choiceSource[i]?.label ?? "",
        target: choiceSource[i]?.target ?? "",
        delta: rules.map(() => ""),
      })).slice(0, 4),
      nextArc: n.end === "clear" ? (n.next?.[0] ?? "") : "",
    };
  });
  const entryId = b.current && nodes.some((n) => n.id === b.current) ? b.current : (nodes[0]?.id ?? "");
  return {
    title: b.title ?? "",
    rolesText: b.roles.join("，"),
    rules,
    arcs,
    nodes,
    entryId,
    selectedId: entryId || (nodes[0]?.id ?? ""),
  };
}

/** 最小示例：1 篇 3 节点，入口两选项分别通往 dead / clear 结局 */
function makeExampleDraft(): Draft {
  const rules = defaultRules();
  const entry: NodeDraft = {
    id: "n_entry01",
    arc: 0,
    end: "play",
    scene:
      "夜雨敲打着旧书店的玻璃窗，你在一本没有书名的线装书里发现了夹着的纸条。墨迹未干，仿佛写字的人刚刚离开。纸条上写着：不要回头，镜子里的人不是你。",
    stats: [80, 80, 0],
    choices: [
      { label: "拿起纸条仔细辨认上面的字迹", target: "n_dead01", delta: ["0", "-10", "1"] },
      { label: "转身看向身后的那面旧铜镜", target: "n_clear01", delta: ["0", "-5", "1"] },
    ],
    nextArc: "",
  };
  const dead: NodeDraft = {
    id: "n_dead01",
    arc: 0,
    end: "dead",
    scene:
      "你低头辨认字迹，却发现那些字正是你自己的笔迹。一只冰冷的手轻轻搭上肩头，书店的灯骤然熄灭，雨夜只剩下钟声。这条探索路线到此为止。",
    stats: [0, 30, 1],
    choices: [makeChoice(3), makeChoice(3)],
    nextArc: "",
  };
  const clear: NodeDraft = {
    id: "n_clear01",
    arc: 0,
    end: "clear",
    scene:
      "铜镜里映出的不是你的脸，而是一座沉睡在迷雾中的古城。镜中人向你招手，冰冷的镜面荡开如水的涟漪。你深吸一口气，踏入了镜中的下一段旅程。",
    stats: [80, 60, 1],
    choices: [makeChoice(3), makeChoice(3)],
    nextArc: "",
  };
  return {
    title: "最小示例 · 雾港旧书店",
    rolesText: "主角",
    rules,
    arcs: [{ title: "第一篇 · 雨夜书店", summary: "深夜营业的旧书店里，主角捡到一张不该出现的纸条。" }],
    nodes: [entry, dead, clear],
    entryId: entry.id,
    selectedId: entry.id,
  };
}

/** 实时校验：error 阻止保存，warning 仅提示 */
function validate(d: Draft): Issue[] {
  const issues: Issue[] = [];
  const error = (text: string) => issues.push({ level: "error", text });
  const warn = (text: string) => issues.push({ level: "warning", text });

  if (!d.title.trim()) error("书名不能为空。");
  if (parseRoles(d.rolesText).length === 0) error("至少需要 1 个扮演角色（默认「主角」）。");

  if (d.rules.length < 3 || d.rules.length > 6) {
    error(`数值规则需要 3–6 项，当前为 ${d.rules.length} 项。`);
  }
  const ruleNames = new Set<string>();
  d.rules.forEach((r, i) => {
    const name = r.name.trim();
    if (!name) error(`第 ${i + 1} 项数值规则的名称为空。`);
    else if (ruleNames.has(name)) error(`数值规则名称重复：「${name}」，名称必须唯一。`);
    else ruleNames.add(name);
  });
  const life = d.rules.find((r) => r.name.trim() === "生命");
  if (life && life.initial <= 0) error("存在「生命」规则时，其初始值必须为正数。");

  if (d.arcs.length < 1) error("至少需要 1 个篇章。");
  d.arcs.forEach((a, i) => {
    if (!a.title.trim()) error(`第 ${i + 1} 篇的标题不能为空。`);
  });

  if (d.nodes.length === 0) error("至少需要 1 个节点。");

  // 第一遍：收集 id，检查非空与唯一
  const ids = new Set<string>();
  d.nodes.forEach((n) => {
    const id = n.id.trim();
    if (!id) error("存在 id 为空的节点，请填写唯一 id。");
    else if (ids.has(id)) error(`节点 id 重复：「${id}」，id 必须唯一。`);
    else ids.add(id);
  });

  // 第二遍：引用与内容检查（允许前向引用）
  d.nodes.forEach((n) => {
    const label = n.id.trim() || "（空 id）";
    if (n.arc < 0 || n.arc >= d.arcs.length) {
      error(`节点「${label}」的所属篇号超出当前篇章范围。`);
    }
    const sceneLen = n.scene.trim().length;
    if (sceneLen < 40) {
      warn(`节点「${label}」正文不足 40 字（当前 ${sceneLen} 字），建议 80–500 字以保证剧情密度。`);
    }
    if (n.end === "play") {
      if (n.choices.length < 2 || n.choices.length > 4) {
        error(`节点「${label}」是进行中节点，需要 2–4 个选项，当前为 ${n.choices.length} 个。`);
      }
      n.choices.forEach((c, i) => {
        const text = c.label.trim();
        if (!text) error(`节点「${label}」的第 ${i + 1} 个选项文案为空。`);
        else if (text.length < 12 || text.length > 30) {
          warn(`节点「${label}」的选项「${text.slice(0, 12)}${text.length > 12 ? "…" : ""}」长度 ${text.length} 字，建议 12–30 字。`);
        }
        if (!c.target) {
          error(`节点「${label}」的选项「${text || `第 ${i + 1} 项`}」尚未选择跳转目标节点。`);
        } else if (!ids.has(c.target)) {
          error(`节点「${label}」的选项「${text || i + 1}」指向不存在的节点 id「${c.target}」。`);
        }
      });
    } else if (n.end === "clear" && n.nextArc && !ids.has(n.nextArc)) {
      error(`通关节点「${label}」的跨篇入口指向不存在的节点 id「${n.nextArc}」。`);
    }
  });

  if (!d.entryId || !ids.has(d.entryId)) {
    error("必须指定一个存在的节点作为入口（在左侧节点列表点击「设为入口」）。");
  }
  return issues;
}

/** 严格按契约映射为 src/types.ts 的 Book */
function buildBook(d: Draft, initial?: Book): Book {
  const roles = parseRoles(d.rolesText);
  const entryId = d.entryId;
  // 入口节点排到数组首位，保证 Reader 的 bakedEntry（首个 baked 且无 parent）与 current 一致
  const ordered = [...d.nodes].sort((a, b) => {
    if (a.id === entryId) return -1;
    if (b.id === entryId) return 1;
    return 0;
  });
  const steps: Step[] = ordered.map((n): Step => {
    const isEntry = n.id === entryId;
    const firstChoiceLabel = n.choices[0]?.label.trim();
    return {
      id: n.id.trim(),
      action: isEntry
        ? "进入故事"
        : firstChoiceLabel || (n.end === "play" ? "继续" : n.end === "dead" ? "走向结局" : "进入下一篇"),
      role: roles[0] ?? "主角",
      arc: n.arc,
      scene: n.scene,
      options: n.end === "play" ? n.choices.map((c) => c.label.trim()) : [],
      stats: d.rules.map((r, i) => clampNum(n.stats[i] ?? r.initial, 0, r.max)),
      memory: "",
      end: n.end,
      next:
        n.end === "play"
          ? n.choices.map((c) => c.target)
          : n.end === "clear" && n.nextArc
            ? [n.nextArc]
            : [],
      baked: true,
    };
  });

  const book: Book = {
    id: initial?.id ?? crypto.randomUUID(),
    cover: initial?.cover ?? nextCoverIndex(),
    title: d.title.trim(),
    source: "原创",
    updated: Date.now(),
    chapters: d.arcs.map((a) => ({
      title: a.title.trim(),
      text: a.summary.trim() || a.title.trim(),
    })),
    arcs: d.arcs.map((a, i) => ({
      title: a.title.trim(),
      start: i,
      summary: a.summary.trim(),
    })),
    roles,
    rules: d.rules.map((r) => ({
      name: r.name.trim(),
      max: r.max,
      initial: r.initial,
      description: r.description.trim(),
    })),
    nodes: steps,
    current: entryId,
    prepared: d.arcs.length,
  };
  return book;
}

/* ------------------------------ 局部展示组件 ------------------------------ */

const tagBase: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 3,
  fontSize: 11,
  fontWeight: "bold",
  fontStyle: "normal",
  letterSpacing: 0,
  padding: "2px 7px",
  border: "1px solid currentColor",
  whiteSpace: "nowrap",
};

function EndTag({ end }: { end: Ending }) {
  if (end === "dead") return <span style={{ ...tagBase, background: "#3a3340", color: "#ffb3c2" }}>死亡</span>;
  if (end === "clear") return <span style={{ ...tagBase, background: "#e3f7ec", color: "#0a7a43" }}>通关</span>;
  return <span style={{ ...tagBase, background: "#e9edff", color: "#2b3a99" }}>进行中</span>;
}

function RulesEditor(props: {
  rules: RuleDraft[];
  onUpdate: (index: number, patch: Partial<RuleDraft>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const { rules, onUpdate, onAdd, onRemove } = props;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <b style={{ fontSize: 14 }}>数值规则（3–6 项，默认 生命 / 理智 / 线索）</b>
        <button type="button" className="light" onClick={onAdd} disabled={rules.length >= 6}>
          <Plus size={15} />
          新增规则
        </button>
      </div>
      {rules.map((r, i) => (
        <div
          key={i}
          className="row"
          style={{ alignItems: "flex-end", background: "#fff", border: "1px solid #d8d2c4", padding: 10, gap: 10 }}
        >
          <label style={{ flex: "2 1 130px" }}>
            名称
            <input
              value={r.name}
              maxLength={12}
              aria-label={`规则 ${i + 1} 名称`}
              onChange={(e) => onUpdate(i, { name: e.target.value })}
            />
          </label>
          <label style={{ flex: "0 0 92px" }}>
            上限
            <input
              type="number"
              min={1}
              max={100}
              value={r.max}
              aria-label={`${r.name} 上限`}
              onChange={(e) => onUpdate(i, { max: clampNum(e.target.valueAsNumber, 1, 100) })}
            />
          </label>
          <label style={{ flex: "0 0 92px" }}>
            初始
            <input
              type="number"
              min={0}
              max={r.max}
              value={r.initial}
              aria-label={`${r.name} 初始值`}
              onChange={(e) => onUpdate(i, { initial: clampNum(e.target.valueAsNumber, 0, r.max) })}
            />
          </label>
          <label style={{ flex: "3 1 200px" }}>
            一句话说明
            <input
              value={r.description}
              maxLength={60}
              placeholder="例如：生命归零进入死亡结局"
              onChange={(e) => onUpdate(i, { description: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="light"
            style={{ flexShrink: 0 }}
            title="删除该规则（至少保留 3 项）"
            aria-label={`删除规则 ${r.name}`}
            disabled={rules.length <= 3}
            onClick={() => onRemove(i)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

function ArcsEditor(props: {
  arcs: ArcDraft[];
  onUpdate: (index: number, patch: Partial<ArcDraft>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const { arcs, onUpdate, onAdd, onRemove } = props;
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <b style={{ fontSize: 14 }}>篇章（1–7 篇；节点的所属篇号会与此处同步）</b>
        <button type="button" className="light" onClick={onAdd} disabled={arcs.length >= 7}>
          <Plus size={15} />
          新增篇章
        </button>
      </div>
      {arcs.map((a, i) => (
        <div
          key={i}
          className="row"
          style={{ alignItems: "flex-end", background: "#fff", border: "1px solid #d8d2c4", padding: 10, gap: 10 }}
        >
          <span
            style={{ ...tagBase, background: "var(--ink)", color: "#fff", padding: "8px 10px", flexShrink: 0 }}
          >
            第 {i + 1} 篇
          </span>
          <label style={{ flex: "2 1 180px" }}>
            标题
            <input
              value={a.title}
              maxLength={30}
              aria-label={`第 ${i + 1} 篇标题`}
              onChange={(e) => onUpdate(i, { title: e.target.value })}
            />
          </label>
          <label style={{ flex: "4 1 280px" }}>
            概要（可选，同时作为章节正文兜底）
            <input
              value={a.summary}
              maxLength={120}
              placeholder="这一篇的核心冲突、舞台或结局走向"
              onChange={(e) => onUpdate(i, { summary: e.target.value })}
            />
          </label>
          <button
            type="button"
            className="light"
            style={{ flexShrink: 0 }}
            title="删除该篇章（其下节点会并入第一篇）"
            aria-label={`删除第 ${i + 1} 篇`}
            disabled={arcs.length <= 1}
            onClick={() => onRemove(i)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

function NodeList(props: {
  nodes: NodeDraft[];
  selectedId: string;
  entryId: string;
  onSelect: (id: string) => void;
  onSetEntry: (id: string) => void;
  onAdd: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const { nodes, selectedId, entryId, onSelect, onSetEntry, onAdd, onDuplicate, onDelete } = props;
  const current = nodes.find((n) => n.id === selectedId);
  return (
    <div className="stack" style={{ gap: 10, flex: "0 1 248px", minWidth: 0 }}>
      <div
        className="stack"
        style={{
          gap: 6,
          maxHeight: "62vh",
          overflow: "auto",
          padding: 2,
          alignContent: "flex-start",
        }}
      >
        {nodes.length === 0 && <p className="muted" style={{ fontSize: 13 }}>还没有节点，点击下方按钮新增。</p>}
        {nodes.map((n) => {
          const active = n.id === selectedId;
          const isEntry = n.id === entryId;
          return (
            <div
              key={n.id}
              role="button"
              tabIndex={0}
              onClick={() => onSelect(n.id)}
              onKeyDown={(e) => {
                if (e.target instanceof HTMLElement && e.target.closest("button")) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(n.id);
                }
              }}
              aria-current={active}
              style={{
                textAlign: "left",
                width: "100%",
                padding: "8px 10px",
                background: active ? "#fff" : "#fbf9f2",
                color: "var(--ink)",
                border: `2px solid ${active ? "var(--accent)" : "#d8d2c4"}`,
                boxShadow: active ? "3px 3px 0 var(--accent)" : "none",
                cursor: "pointer",
              }}
            >
              <span className="row" style={{ justifyContent: "space-between", gap: 6, flexWrap: "nowrap" }}>
                <b
                  style={{
                    fontSize: 12,
                    fontFamily: "ui-monospace, Consolas, monospace",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {n.id || "（空 id）"}
                </b>
                <EndTag end={n.end} />
              </span>
              <small style={{ display: "block", color: "#7a7468", marginTop: 3, lineHeight: 1.4 }}>
                第 {n.arc + 1} 篇 · {n.scene.trim().slice(0, 12) || "（暂无正文）"}
                {n.scene.trim().length > 12 ? "…" : ""}
              </small>
              <span className="row" style={{ marginTop: 6, gap: 6 }}>
                {isEntry ? (
                  <span
                    style={{ ...tagBase, background: "var(--accent)", color: "#fff", borderColor: "var(--accent)" }}
                  >
                    <Flag size={11} />
                    入口
                  </span>
                ) : (
                  <button
                    type="button"
                    className="light"
                    title="把该节点设为全书入口（current 指向它）"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSetEntry(n.id);
                    }}
                    style={{ ...tagBase, padding: "2px 8px" }}
                  >
                    <Flag size={11} />
                    设为入口
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
      <button type="button" className="red" onClick={onAdd}>
        <Plus size={16} />
        新增节点
      </button>
      <div className="row" style={{ gap: 8 }}>
        <button
          type="button"
          className="light"
          style={{ flex: 1 }}
          disabled={!current}
          onClick={() => current && onDuplicate(current.id)}
        >
          <Copy size={15} />
          复制当前节点
        </button>
        <button
          type="button"
          className="light"
          style={{ flex: 1 }}
          disabled={!current}
          onClick={() => current && onDelete(current.id)}
        >
          <Trash2 size={15} />
          删除当前节点
        </button>
      </div>
    </div>
  );
}

function NodeForm(props: {
  node: NodeDraft;
  rules: RuleDraft[];
  arcs: ArcDraft[];
  onChange: (patch: Partial<NodeDraft>) => void;
  onRename: (nextId: string) => void;
}) {
  const { node, rules, arcs, onChange, onRename } = props;
  return (
    <div className="stack" style={{ gap: 12, flex: "1 1 340px", minWidth: 0 }}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <label style={{ flex: "2 1 200px" }}>
          节点 id（唯一、非空，可修改）
          <input
            value={node.id}
            aria-label="节点 id"
            spellCheck={false}
            style={{ fontFamily: "ui-monospace, Consolas, monospace" }}
            onChange={(e) => onRename(e.target.value.trim())}
          />
        </label>
        <label style={{ flex: "1 1 150px" }}>
          所属篇章
          <select value={node.arc} aria-label="所属篇章" onChange={(e) => onChange({ arc: Number(e.target.value) })}>
            {arcs.map((a, i) => (
              <option key={i} value={i}>
                第 {i + 1} 篇 · {a.title.trim() || "未命名"}
              </option>
            ))}
          </select>
        </label>
        <label style={{ flex: "1 1 130px" }}>
          结局类型
          <select value={node.end} aria-label="结局类型" onChange={(e) => onChange({ end: e.target.value as Ending })}>
            <option value="play">进行中 play</option>
            <option value="dead">死亡 dead</option>
            <option value="clear">通关 clear</option>
          </select>
        </label>
      </div>

      <label>
        正文 scene（建议 80–500 字，低于 40 字仅警告）
        <textarea
          rows={8}
          value={node.scene}
          aria-label="节点正文"
          placeholder="描写玩家进入该节点时看到的场景、人物与事态……"
          onChange={(e) => onChange({ scene: e.target.value })}
        />
        <small className="muted" style={{ alignSelf: "flex-end" }}>
          当前 {node.scene.trim().length} 字
        </small>
      </label>

      <div>
        <b style={{ fontSize: 13, display: "block", marginBottom: 8 }}>节点数值 stats（新建节点默认取规则初始值）</b>
        <div className="row" style={{ gap: 10 }}>
          {rules.map((r, i) => (
            <label key={i} style={{ flex: "1 1 110px", gap: 6 }}>
              <small style={{ fontWeight: "bold" }}>
                {r.name}（0–{r.max}）
              </small>
              <input
                type="number"
                min={0}
                max={r.max}
                value={node.stats[i] ?? r.initial}
                aria-label={`节点${r.name}`}
                onChange={(e) => {
                  const next = node.stats.slice();
                  next[i] = clampNum(e.target.valueAsNumber, 0, r.max);
                  onChange({ stats: next });
                }}
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 按篇分组的节点选择器（选项跳转 / clear 跨篇共用） */
function NodeTargetSelect(props: {
  value: string;
  nodes: NodeDraft[];
  arcs: ArcDraft[];
  allowEmpty: boolean;
  emptyText: string;
  label: string;
  onChange: (id: string) => void;
}) {
  const { value, nodes, arcs, allowEmpty, emptyText, label, onChange } = props;
  const grouped = arcs.map((_, ai) => nodes.filter((n) => n.arc === ai));
  const loose = nodes.filter((n) => n.arc < 0 || n.arc >= arcs.length);
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {allowEmpty && <option value="">{emptyText}</option>}
      {!allowEmpty && <option value="">— 请选择跳转节点 —</option>}
      {arcs.map((a, ai) => (
        <optgroup key={ai} label={`第 ${ai + 1} 篇 · ${a.title.trim() || "未命名"}`}>
          {grouped[ai].map((n) => (
            <option key={n.id} value={n.id}>
              {n.id} · {n.scene.trim().slice(0, 12) || "（无正文）"}
            </option>
          ))}
        </optgroup>
      ))}
      {loose.length > 0 && (
        <optgroup label="篇号异常的节点">
          {loose.map((n) => (
            <option key={n.id} value={n.id}>
              {n.id} · 第 {n.arc + 1} 篇（超出范围）
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

function ChoicePanel(props: {
  node: NodeDraft;
  nodes: NodeDraft[];
  rules: RuleDraft[];
  arcs: ArcDraft[];
  applyNote: string;
  onPatch: (patch: Partial<NodeDraft>) => void;
  onChoice: (index: number, patch: Partial<ChoiceDraft>) => void;
  onAddChoice: () => void;
  onRemoveChoice: (index: number) => void;
  onDelta: (choiceIndex: number, ruleIndex: number, value: string) => void;
  onApplyDelta: (choiceIndex: number) => void;
}) {
  const {
    node,
    nodes,
    rules,
    arcs,
    applyNote,
    onPatch,
    onChoice,
    onAddChoice,
    onRemoveChoice,
    onDelta,
    onApplyDelta,
  } = props;

  if (node.end === "dead") {
    return (
      <div className="stack" style={{ gap: 12, flex: "1 1 360px", minWidth: 0 }}>
        <div
          className="stack"
          style={{
            gap: 10,
            padding: 18,
            background: "#f2f0ea",
            borderLeft: "5px solid var(--ink)",
            color: "#4a463e",
          }}
        >
          <span className="row" style={{ gap: 8, fontWeight: "bold" }}>
            <Skull size={18} />
            死亡节点没有选项
          </span>
          <small style={{ fontSize: 13, lineHeight: 1.7 }}>
            游玩时 Reader 会显示死亡结局面板与「回到上一个节点 / 时间线回退」入口，不会渲染选项，也不会发起模型请求。
            请在左侧继续编辑正文，或把结局类型改回「进行中」以恢复选项编辑。
          </small>
        </div>
      </div>
    );
  }

  if (node.end === "clear") {
    return (
      <div className="stack" style={{ gap: 12, flex: "1 1 360px", minWidth: 0 }}>
        <label>
          进入下一篇的入口节点（可选，终局留空）
          <NodeTargetSelect
            label="下一篇入口节点"
            value={node.nextArc}
            nodes={nodes}
            arcs={arcs}
            allowEmpty
            emptyText="留空 = 最终结局（全书完）"
            onChange={(id) => onPatch({ nextArc: id })}
          />
        </label>
        <div
          className="stack"
          style={{ gap: 8, padding: 14, background: "#eef7f1", borderLeft: "5px solid #0a7a43", color: "#235038" }}
        >
          <small style={{ fontSize: 13, lineHeight: 1.7 }}>
            保存时该 id 会写入 <b>next=[该id]</b>。Reader 的通关面板点击「继承结局，进入下一篇」时，
            会通过 <b>next[0]</b> 零请求即时 jump 到该节点；留空则显示「全书完」。
          </small>
        </div>
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 10, flex: "1 1 380px", minWidth: 0 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <b style={{ fontSize: 14 }}>选项与跳转（{node.choices.length}/4，至少 2 项）</b>
        <button type="button" className="light" onClick={onAddChoice} disabled={node.choices.length >= 4}>
          <Plus size={15} />
          新增选项
        </button>
      </div>

      {node.choices.map((c, ci) => (
        <div
          key={ci}
          className="stack"
          style={{ gap: 8, padding: 12, background: "#fff", border: "2px solid #222" }}
        >
          <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
            <b style={{ fontSize: 13 }}>选项 {ci + 1}</b>
            <button
              type="button"
              className="light"
              style={{ padding: "4px 8px" }}
              disabled={node.choices.length <= 2}
              title="删除该选项（至少保留 2 项）"
              aria-label={`删除选项 ${ci + 1}`}
              onClick={() => onRemoveChoice(ci)}
            >
              <Trash2 size={14} />
            </button>
          </div>
          <input
            value={c.label}
            maxLength={60}
            aria-label={`选项 ${ci + 1} 文案`}
            placeholder="玩家看到的选项文案，建议 12–30 字"
            onChange={(e) => onChoice(ci, { label: e.target.value })}
          />
          <NodeTargetSelect
            label={`选项 ${ci + 1} 跳转目标`}
            value={c.target}
            nodes={nodes}
            arcs={arcs}
            allowEmpty={false}
            emptyText=""
            onChange={(id) => onChoice(ci, { target: id })}
          />
          <div>
            <small className="muted" style={{ display: "block", marginBottom: 6 }}>
              数值增量 delta（仅编辑器元数据，留空视为 0；不会直接写入存档 Step）
            </small>
            <div className="row" style={{ gap: 8 }}>
              {rules.map((r, ri) => (
                <label key={ri} style={{ flex: "1 1 64px", gap: 4 }}>
                  <small style={{ fontWeight: "bold" }}>{r.name}</small>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={c.delta[ri] ?? ""}
                    aria-label={`选项${ci + 1}对${r.name}的增量`}
                    placeholder="0"
                    onChange={(e) => onDelta(ci, ri, e.target.value)}
                  />
                </label>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="light"
            style={{ alignSelf: "flex-start", padding: "6px 10px", fontSize: 12 }}
            disabled={!c.target}
            title={c.target ? `把这组 delta 累加到节点 ${c.target} 的 stats，并夹取到 0..max` : "请先选择跳转目标节点"}
            onClick={() => onApplyDelta(ci)}
          >
            按 delta 应用到目标节点数值
          </button>
        </div>
      ))}

      {applyNote && (
        <small style={{ color: "#0a7a43", fontWeight: "bold" }} role="status">
          {applyNote}
        </small>
      )}
    </div>
  );
}

function IssueList({ issues }: { issues: Issue[] }) {
  const errorCount = issues.filter((i) => i.level === "error").length;
  const warningCount = issues.length - errorCount;
  return (
    <section className="card">
      <div className="cardHead">
        <h3>实时校验清单</h3>
        <small>
          {errorCount} 个错误（阻止保存） · {warningCount} 个警告（仍可保存）
        </small>
      </div>
      {issues.length === 0 ? (
        <p style={{ color: "#0a7a43", fontSize: 14 }}>
          校验通过：入口、篇章、数值规则与全部跳转路由完整，保存后即可在 Reader 中离线即时游玩。
        </p>
      ) : (
        <ul className="stack" style={{ gap: 6, margin: 0, padding: 0, listStyle: "none" }}>
          {issues.map((it, i) => {
            const isError = it.level === "error";
            return (
              <li
                key={i}
                style={{
                  display: "flex",
                  gap: 8,
                  alignItems: "flex-start",
                  fontSize: 13,
                  lineHeight: 1.6,
                  padding: "7px 10px",
                  background: isError ? "#fdecef" : "#fff7e0",
                  borderLeft: `4px solid ${isError ? "var(--accent)" : "#d9a400"}`,
                  color: isError ? "#a30022" : "#7a5b00",
                }}
              >
                <TriangleAlert size={15} style={{ marginTop: 3, flexShrink: 0 }} />
                <span>{it.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/* -------------------------------- 主组件 -------------------------------- */

export default function Editor(props: EditorProps) {
  const { initial, onClose, onSave } = props;
  const [draft, setDraft] = useState<Draft>(() => (initial ? draftFromBook(initial) : defaultDraft()));
  const [saving, setSaving] = useState(false);
  const [applyNote, setApplyNote] = useState("");

  const issues = useMemo(() => validate(draft), [draft]);
  const errorCount = issues.filter((i) => i.level === "error").length;
  const selected = draft.nodes.find((n) => n.id === draft.selectedId) ?? draft.nodes[0] ?? null;

  function patch(p: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...p }));
  }

  function patchNode(id: string, p: Partial<NodeDraft>) {
    setDraft((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, ...p } : n)) }));
  }

  /* 规则增删改：同步所有节点 stats 与选项 delta 的长度 */
  function updateRule(index: number, rulePatch: Partial<RuleDraft>) {
    setDraft((d) => {
      const rules = d.rules.map((r, i) => (i === index ? { ...r, ...rulePatch } : r));
      return {
        ...d,
        rules,
        nodes: d.nodes.map((n) => ({
          ...n,
          stats: rules.map((r, i) => clampNum(n.stats[i] ?? r.initial, 0, r.max)),
        })),
      };
    });
  }

  function addRule() {
    setDraft((d) => {
      if (d.rules.length >= 6) return d;
      const rule: RuleDraft = {
        name: `数值${d.rules.length + 1}`,
        max: 100,
        initial: 50,
        description: "",
      };
      return {
        ...d,
        rules: [...d.rules, rule],
        nodes: d.nodes.map((n) => ({
          ...n,
          stats: [...n.stats, rule.initial],
          choices: n.choices.map((c) => ({ ...c, delta: [...c.delta, ""] })),
        })),
      };
    });
  }

  function removeRule(index: number) {
    setDraft((d) => {
      if (d.rules.length <= 3) return d;
      return {
        ...d,
        rules: d.rules.filter((_, i) => i !== index),
        nodes: d.nodes.map((n) => ({
          ...n,
          stats: n.stats.filter((_, i) => i !== index),
          choices: n.choices.map((c) => ({ ...c, delta: c.delta.filter((_, i) => i !== index) })),
        })),
      };
    });
  }

  /* 篇章增删 */
  function updateArc(index: number, arcPatch: Partial<ArcDraft>) {
    setDraft((d) => ({ ...d, arcs: d.arcs.map((a, i) => (i === index ? { ...a, ...arcPatch } : a)) }));
  }

  function addArc() {
    setDraft((d) =>
      d.arcs.length >= 7 ? d : { ...d, arcs: [...d.arcs, { title: `第 ${d.arcs.length + 1} 篇`, summary: "" }] },
    );
  }

  function removeArc(index: number) {
    setDraft((d) => {
      if (d.arcs.length <= 1) return d;
      const arcs = d.arcs.filter((_, i) => i !== index);
      // 被删篇中的节点并入第一篇，其后篇号前移
      const nodes = d.nodes.map((n) =>
        n.arc === index ? { ...n, arc: 0 } : n.arc > index ? { ...n, arc: n.arc - 1 } : n,
      );
      return { ...d, arcs, nodes };
    });
  }

  /* 节点增删复制与 id 重命名（级联更新所有引用） */
  function addNode() {
    setDraft((d) => {
      const taken = new Set(d.nodes.map((n) => n.id));
      const baseArc = d.nodes.find((n) => n.id === d.selectedId)?.arc ?? d.nodes[0]?.arc ?? 0;
      const arc = clampNum(baseArc, 0, Math.max(0, d.arcs.length - 1));
      const node = makeNode(arc, d.rules, taken);
      return {
        ...d,
        nodes: [...d.nodes, node],
        selectedId: node.id,
        entryId: d.entryId || node.id,
      };
    });
  }

  function duplicateNode(id: string) {
    setDraft((d) => {
      const src = d.nodes.find((n) => n.id === id);
      if (!src) return d;
      const taken = new Set(d.nodes.map((n) => n.id));
      const copy: NodeDraft = {
        ...src,
        id: genId(taken),
        stats: [...src.stats],
        choices: src.choices.map((c) => ({ ...c, delta: [...c.delta] })),
      };
      const idx = d.nodes.findIndex((n) => n.id === id);
      const nodes = [...d.nodes];
      nodes.splice(idx + 1, 0, copy);
      return { ...d, nodes, selectedId: copy.id };
    });
  }

  function deleteNode(id: string) {
    const target = draft.nodes.find((n) => n.id === id);
    if (!target) return;
    if (!window.confirm(`确定删除节点「${id}」吗？\n其他节点中指向它的跳转目标会被清空，需要重新选择。`)) return;
    setDraft((d) => {
      const nodes = d.nodes
        .filter((n) => n.id !== id)
        .map((n) => ({
          ...n,
          choices: n.choices.map((c) => (c.target === id ? { ...c, target: "" } : c)),
          nextArc: n.nextArc === id ? "" : n.nextArc,
        }));
      return {
        ...d,
        nodes,
        entryId: d.entryId === id ? (nodes[0]?.id ?? "") : d.entryId,
        selectedId: d.selectedId === id ? (nodes[0]?.id ?? "") : d.selectedId,
      };
    });
  }

  function renameNode(oldId: string, nextId: string) {
    setDraft((d) => ({
      ...d,
      selectedId: d.selectedId === oldId ? nextId : d.selectedId,
      entryId: d.entryId === oldId ? nextId : d.entryId,
      nodes: d.nodes.map((n) => {
        if (n.id === oldId) return { ...n, id: nextId };
        return {
          ...n,
          choices: n.choices.map((c) => (c.target === oldId ? { ...c, target: nextId } : c)),
          nextArc: n.nextArc === oldId ? nextId : n.nextArc,
        };
      }),
    }));
  }

  /* 选项编辑 */
  function patchChoice(nodeId: string, index: number, choicePatch: Partial<ChoiceDraft>) {
    patchNode(nodeId, {
      choices: draft.nodes
        .find((n) => n.id === nodeId)
        ?.choices.map((c, i) => (i === index ? { ...c, ...choicePatch } : c)),
    });
  }

  function addChoice(nodeId: string) {
    const node = draft.nodes.find((n) => n.id === nodeId);
    if (!node || node.choices.length >= 4) return;
    patchNode(nodeId, { choices: [...node.choices, makeChoice(draft.rules.length)] });
  }

  function removeChoice(nodeId: string, index: number) {
    const node = draft.nodes.find((n) => n.id === nodeId);
    if (!node || node.choices.length <= 2) return;
    patchNode(nodeId, { choices: node.choices.filter((_, i) => i !== index) });
  }

  function updateDelta(nodeId: string, choiceIndex: number, ruleIndex: number, value: string) {
    const node = draft.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    patchNode(nodeId, {
      choices: node.choices.map((c, i) =>
        i === choiceIndex
          ? { ...c, delta: c.delta.map((dv, ri) => (ri === ruleIndex ? value : dv)) }
          : c,
      ),
    });
  }

  /** 把某个选项的 delta 累积应用到它选中的目标节点 stats（夹取 0..max） */
  function applyChoiceDelta(nodeId: string, choiceIndex: number) {
    const src = draft.nodes.find((n) => n.id === nodeId);
    const choice = src?.choices[choiceIndex];
    if (!src || !choice || !choice.target) return;
    const targetId = choice.target;
    setDraft((d) => ({
      ...d,
      nodes: d.nodes.map((n) => {
        if (n.id !== targetId) return n;
        return {
          ...n,
          stats: d.rules.map((r, i) => {
            const raw = Number.parseInt(choice.delta[i] ?? "", 10);
            const delta = Number.isFinite(raw) ? raw : 0;
            return clampNum((n.stats[i] ?? r.initial) + delta, 0, r.max);
          }),
        };
      }),
    }));
    const text = choice.label.trim() || `选项 ${choiceIndex + 1}`;
    setApplyNote(`已把「${text}」的 delta 累积应用到节点 ${targetId} 的数值。`);
    window.setTimeout(() => setApplyNote(""), 2800);
  }

  function loadExample() {
    setDraft(makeExampleDraft());
    setApplyNote("");
  }

  async function handleSave() {
    const currentIssues = validate(draft);
    if (currentIssues.some((i) => i.level === "error")) return;
    setSaving(true);
    try {
      const book = buildBook(draft, initial);
      await onSave(book);
      onClose();
    } catch (e) {
      window.alert(
        `保存失败：${e instanceof Error ? e.message : "未知错误"}\n编辑器内容仍保留，可重试或检查浏览器本地存储权限。`,
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mask editorMask" style={{ padding: 12, zIndex: 20 }}>
      <section
        className="panel editorPanel"
        role="dialog"
        aria-modal="true"
        aria-label="分支剧本编辑器"
        style={{
          width: "min(1380px, 100%)",
          maxHeight: "95dvh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div className="bar between" style={{ gap: 10, padding: "10px 16px" }}>
          <b style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 18, minWidth: 0 }}>
            <ListTree size={20} style={{ flexShrink: 0 }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              分支剧本编辑器（离线可玩）
            </span>
          </b>
          <div className="row" style={{ gap: 8, flexWrap: "nowrap", flexShrink: 0 }}>
            <button
              type="button"
              className="red"
              disabled={saving || errorCount > 0}
              title={errorCount > 0 ? "请先修正下方校验清单中的错误" : "保存为可离线即时游玩的预制分支书"}
              onClick={() => void handleSave()}
            >
              <Save size={16} />
              {saving ? "保存中…" : "保存到书架"}
            </button>
            <button type="button" className="light" onClick={onClose}>
              取消
            </button>
            <button type="button" aria-label="关闭编辑器" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="stack" style={{ padding: 16, gap: 14, overflow: "auto", flex: "1 1 auto", minHeight: 0 }}>
          <div className="row" style={{ justifyContent: "space-between", gap: 10 }}>
            <span className="muted" style={{ fontSize: 13 }}>
              纯预制节点树：保存后每个选项都能零模型请求即时跳转，无需配置 API。
            </span>
            <button type="button" className="light" onClick={loadExample} style={{ flexShrink: 0 }}>
              <FileJson size={16} />
              填入最小示例
            </button>
          </div>

          {/* 1. 基础信息 */}
          <section className="card">
            <div className="cardHead">
              <h3>一、基础信息</h3>
              <small>书名、扮演角色与全书数值规则</small>
            </div>
            <div className="stack" style={{ gap: 14 }}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <label style={{ flex: "2 1 240px" }}>
                  书名（必填，最多 40 字）
                  <input
                    value={draft.title}
                    maxLength={40}
                    placeholder="例如：雾港旧书店"
                    onChange={(e) => patch({ title: e.target.value })}
                  />
                </label>
                <label style={{ flex: "3 1 320px" }}>
                  扮演角色（用逗号分隔，至少 1 个）
                  <input
                    value={draft.rolesText}
                    placeholder="主角, 侦探, 神秘店主"
                    onChange={(e) => patch({ rolesText: e.target.value })}
                  />
                </label>
              </div>
              <RulesEditor rules={draft.rules} onUpdate={updateRule} onAdd={addRule} onRemove={removeRule} />
            </div>
          </section>

          {/* 2. 篇章 */}
          <section className="card">
            <div className="cardHead">
              <h3>二、篇章 arcs</h3>
              <small>1–7 篇；保存时每篇同步生成一条 chapter 与 arc.start</small>
            </div>
            <ArcsEditor arcs={draft.arcs} onUpdate={updateArc} onAdd={addArc} onRemove={removeArc} />
          </section>

          {/* 3. 节点编辑三栏 */}
          <section className="card" style={{ padding: 14 }}>
            <div className="cardHead">
              <h3>三、节点与分支跳转</h3>
              <small>
                左：节点列表 · 中：正文与数值 · 右：选项路由（窄屏自动纵向堆叠）
              </small>
            </div>
            <div style={{ display: "flex", gap: 14, alignItems: "flex-start", flexWrap: "wrap" }}>
              <NodeList
                nodes={draft.nodes}
                selectedId={draft.selectedId}
                entryId={draft.entryId}
                onSelect={(id) => patch({ selectedId: id })}
                onSetEntry={(id) => patch({ entryId: id })}
                onAdd={addNode}
                onDuplicate={duplicateNode}
                onDelete={deleteNode}
              />
              {selected ? (
                <>
                  <NodeForm
                    node={selected}
                    rules={draft.rules}
                    arcs={draft.arcs}
                    onChange={(p) => patchNode(selected.id, p)}
                    onRename={(nextId) => renameNode(selected.id, nextId)}
                  />
                  <ChoicePanel
                    node={selected}
                    nodes={draft.nodes}
                    rules={draft.rules}
                    arcs={draft.arcs}
                    applyNote={applyNote}
                    onPatch={(p) => patchNode(selected.id, p)}
                    onChoice={(i, cp) => patchChoice(selected.id, i, cp)}
                    onAddChoice={() => addChoice(selected.id)}
                    onRemoveChoice={(i) => removeChoice(selected.id, i)}
                    onDelta={(ci, ri, v) => updateDelta(selected.id, ci, ri, v)}
                    onApplyDelta={(ci) => applyChoiceDelta(selected.id, ci)}
                  />
                </>
              ) : (
                <div className="emptyCard" style={{ flex: "1 1 100%" }}>
                  <ListTree size={34} />
                  <h2>暂无节点</h2>
                  <p>点击左侧「新增节点」，或先填入最小示例查看完整结构。</p>
                </div>
              )}
            </div>
          </section>

          {/* 4. 校验清单 */}
          <IssueList issues={issues} />

          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button
              type="button"
              className="red"
              disabled={saving || errorCount > 0}
              onClick={() => void handleSave()}
            >
              <Save size={16} />
              {saving ? "保存中…" : errorCount > 0 ? `还有 ${errorCount} 个错误，无法保存` : "保存到书架"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
