import { useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ArrowLeft,
  BookMarked,
  Clapperboard,
  Clock3,
  Download,
  Loader2,
  RotateCcw,
  ScrollText,
  Search,
  Share2,
  Sparkles,
  Square,
  Skull,
  Trophy,
  Volume2,
  Wand2,
  Workflow,
  X,
} from "lucide-react";
import { turn } from "./ai";
// demoTurn 仅在游玩体验书时动态 import("./demo")，避免三本体验剧本进入 Reader 主依赖。
import { CANON_LANE } from "./tianming/canon";
import { getBookUsage } from "./usage";
import { SearchView } from "./SearchView";
import { GraphView } from "./GraphView";
import {
  getEndings,
  recordEnding,
  type EndingRecord,
} from "./endings";
import type { Book, Config, Run, Save, Step } from "./types";

type ViewId =
  | "play"
  | "read"
  | "search"
  | "info"
  | "history"
  | "graph"
  | "gallery";
type ReaderPrefs = {
  fontSize: number;
  lineHeight: number;
  theme: "paper" | "sepia" | "dark";
};

const PREFS_KEY = "fork-reader-prefs-v1";

// 自动剧场模式：仅本机视觉/自动播放偏好，不影响手动阅读的任何既有逻辑。
type TheaterSpeed = "slow" | "normal" | "fast";
const THEATER_USED_KEY = "fork-theater-used";
const THEATER_SPEED_KEY = "fork-theater-speed";
const THEATER_CONF: Record<
  TheaterSpeed,
  { label: string; charMs: number; dwellMs: number }
> = {
  slow: { label: "慢", charMs: 52, dwellMs: 2600 },
  normal: { label: "标准", charMs: 28, dwellMs: 1800 },
  fast: { label: "快", charMs: 14, dwellMs: 1000 },
};

function loadTheaterSpeed(): TheaterSpeed {
  try {
    const v = localStorage.getItem(THEATER_SPEED_KEY);
    if (v === "slow" || v === "normal" || v === "fast") return v;
  } catch {
    /* localStorage 不可用时使用默认速度 */
  }
  return "normal";
}

function loadPrefs(): ReaderPrefs {
  const fallback: ReaderPrefs = {
    fontSize: 17,
    lineHeight: 1.9,
    theme: "paper",
  };
  try {
    return {
      ...fallback,
      ...(JSON.parse(
        localStorage.getItem(PREFS_KEY) || "{}",
      ) as Partial<ReaderPrefs>),
    };
  } catch {
    return fallback;
  }
}

type Props = {
  book: Book;
  config: Config;
  save: Save;
  run: Run;
  settings: () => void;
  back: () => void;
  prep: { id: string; done: number; total: number } | null;
  startPrep: () => void;
  prepOne: () => void;
  stopPrep: () => void;
  /** 完整剧本 chunk 水合中：遮罩全部操作，避免在空桩上游玩/保存。 */
  hydrating?: boolean;
};

function Generating({
  label,
  preview,
}: {
  label: string;
  preview?: string;
}) {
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
      {preview ? (
        <p className="streamPreview">
          {preview}
          <span className="caret" />
        </p>
      ) : (
        <>
          <div className="skeleton" style={{ width: "88%" }} />
          <div className="skeleton" style={{ width: "96%" }} />
          <div className="skeleton" style={{ width: "72%" }} />
          <div className="skeleton" style={{ width: "90%" }} />
        </>
      )}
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
  prepOne,
  stopPrep,
  hydrating = false,
}: Props) {
  const demo = b.source === "体验";
  const p = b.nodes.find((n) => n.id === b.current);
  const prepared = b.prepared ?? (b.roles.length ? b.chapters.length : 0);
  const remain = Math.max(0, b.chapters.length - prepared);
  const activePrep = prep?.id === b.id ? prep : null;
  const [view, setView] = useState<ViewId>(p ? "play" : "info");
  const [chapter, setChapter] = useState(0);
  const [input, setInput] = useState("");
  const [role, setRole] = useState(b.roles[0] ?? "");
  const [pending, setPending] = useState(false);
  // 流式生成中已到达的 scene 片段（仅用于等待期预览，权威结果以最终校验为准）。
  const [streamPreview, setStreamPreview] = useState("");
  const [prefs, setPrefs] = useState<ReaderPrefs>(loadPrefs);
  const [endings, setEndings] = useState<EndingRecord[]>(() =>
    getEndings(b.id),
  );
  const [bookUsage, setBookUsage] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  // 自动剧场模式状态（默认关闭，绝不影响普通手动阅读）。
  const [theater, setTheater] = useState(false);
  const [theaterSpeed, setTheaterSpeed] =
    useState<TheaterSpeed>(loadTheaterSpeed);
  const [typedCount, setTypedCount] = useState(0);
  const [theaterHint, setTheaterHint] = useState("");
  const scrollBox = useRef<HTMLDivElement>(null);
  const index = new Map(b.nodes.map((n, i) => [n.id, i + 1]));
  const currentArc = p ? b.arcs[p.arc] : undefined;
  const nextArc = p ? b.arcs[p.arc + 1] : undefined;

  // 阅读偏好持久化。
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [prefs]);

  // 本书用量：节点数变化（一次游玩落库）后刷新。
  useEffect(() => {
    let alive = true;
    void getBookUsage(b.id).then((u) => {
      if (alive) setBookUsage(u);
    });
    return () => {
      alive = false;
    };
  }, [b.id, b.nodes.length]);

  // 抵达结局节点 → 写入图鉴。
  useEffect(() => {
    if (p && (p.end === "dead" || p.end === "clear")) {
      setEndings(recordEnding(b, p));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p?.id]);

  // 卸载时停止朗读。
  useEffect(() => {
    return () => {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* ignore */
      }
    };
  }, []);

  function toggleSpeak() {
    if (!p || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(p.scene);
    utter.lang = "zh-CN";
    utter.rate = 1.05;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(utter);
  }

  // 结局分享卡：本地 Canvas 生成 PNG，不经过任何网络。
  function downloadShareCard(node: Step) {
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const isDead = node.end === "dead";
    const grad = ctx.createLinearGradient(0, 0, 0, 1200);
    if (isDead) {
      grad.addColorStop(0, "#2b2330");
      grad.addColorStop(1, "#141018");
    } else {
      grad.addColorStop(0, "#7a2e2e");
      grad.addColorStop(1, "#2a1418");
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 900, 1200);

    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.62)";
    ctx.font = "28px 'Microsoft YaHei', sans-serif";
    ctx.fillText("岔页 FORKPAGE · 结局卡", 450, 120);

    ctx.fillStyle = "#f7e9d8";
    ctx.font = "bold 64px 'Microsoft YaHei', sans-serif";
    const title = b.title.length > 12 ? `${b.title.slice(0, 12)}…` : b.title;
    ctx.fillText(title, 450, 240);

    ctx.fillStyle = isDead ? "#d8a7b1" : "#f0c987";
    ctx.font = "bold 44px 'Microsoft YaHei', sans-serif";
    ctx.fillText(
      isDead ? "这条路线到此为止 · 陨落" : `结局 · ${currentArc?.title ?? `第 ${node.arc + 1} 篇`}`,
      450,
      340,
    );

    // 结局正文自动换行。
    ctx.fillStyle = "rgba(247,233,216,0.92)";
    ctx.font = "32px 'Microsoft YaHei', sans-serif";
    const maxWidth = 720;
    const lineHeight = 52;
    const paragraphs = node.scene.split("\n").filter(Boolean);
    const lines: string[] = [];
    for (const para of paragraphs) {
      let line = "";
      for (const ch of para) {
        if (ctx.measureText(line + ch).width > maxWidth && line) {
          lines.push(line);
          line = ch;
        } else {
          line += ch;
        }
      }
      if (line) lines.push(line);
    }
    const maxLines = 11;
    const shown = lines.slice(0, maxLines);
    if (lines.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1].slice(0, -1)}…`;
    let y = 440;
    for (const line of shown) {
      ctx.fillText(line, 450, y);
      y += lineHeight;
    }

    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.font = "26px 'Microsoft YaHei', sans-serif";
    const date = new Date().toLocaleDateString("zh-CN");
    ctx.fillText(
      `${date} · 已收集 ${endings.length} 个结局`,
      450,
      1090,
    );
    ctx.fillText("每个选择都是一条分叉 · forkpage", 450, 1140);

    const a = document.createElement("a");
    a.download = `${b.title}-${node.id}.png`;
    a.href = canvas.toDataURL("image/png");
    a.click();
  }

  function jump(node: Step) {
    run(async () => {
      await save({ ...b, current: node.id });
      setView("play");
      setInput("");
      scrollBox.current?.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /**
   * 走模型生成后果。custom=true 表示这是玩家在输入框自拟的行动：
   * 从预制主线发起时为它单开一条独立支线（lane 取新节点 id）；
   * 支线内的后续行动（无论自由输入还是 AI 选项）都继承同一条 lane。
   */
  async function advance(
    action: string,
    parent?: Step,
    custom = false,
    optionIndex?: number,
  ) {
    if (!demo && !config.key) return settings();
    if (!demo && !b.roles.length) return;
    const arc = parent ? parent.arc + Number(parent.end === "clear") : 0;
    const player = parent?.role || role || b.roles[0];
    if (!demo && !b.arcs[arc]) return;
    setPending(true);
    setStreamPreview("");
    try {
      await run(async (signal) => {
        const result = demo
          ? (await import("./demo")).demoTurn(b, parent, action)
          : await turn(config, b, player, arc, parent, action, signal, {
              onPartial: (fragment) => setStreamPreview(fragment),
            });
        if (signal.aborted) return;
        const id = crypto.randomUUID();
        let lane: string | undefined;
        if (parent?.lane) {
          if (parent.lane === CANON_LANE) {
            // 主线节点：自拟行动开新支线；预制选项缺路由时的兜底生成仍留在主线。
            lane = custom ? id : CANON_LANE;
          } else {
            // 自定义支线内部：AI 选项与继续自拟行动都延续同一 lane。
            lane = parent.lane;
          }
        }
        const node: Step = {
          ...result,
          role: player,
          arc: demo ? (result.arc ?? 0) : arc,
          id,
          parent: parent?.id,
          action,
          lane,
          baked: false,
        };
        // 把新节点固化回父节点：系统选项写 next[index]，自由行动写 actionNext[文本]。
        // 回退后重选同一分支即可零请求直达，不再重复消耗 token。
        let nodes = [...b.nodes, node];
        if (parent) {
          const pi = nodes.findIndex((n) => n.id === parent.id);
          if (pi >= 0) {
            const updated: Step = { ...nodes[pi] };
            if (custom) {
              updated.actionNext = {
                ...(updated.actionNext ?? {}),
                [action]: id,
              };
            } else if (optionIndex !== undefined) {
              const next = [...(updated.next ?? [])];
              while (next.length <= optionIndex) next.push("");
              next[optionIndex] = id;
              updated.next = next;
            }
            nodes[pi] = updated;
          }
        }
        await save({ ...b, nodes, current: node.id });
        setInput("");
        setView("play");
        scrollBox.current?.scrollTo({ top: 0, behavior: "smooth" });
      });
    } finally {
      setPending(false);
      setStreamPreview("");
    }
  }

  /** 点击系统选项：已固化（预制或此前生成过）的分支零请求即时跳转；否则请求模型。 */
  function chooseOption(option: string, index: number, parent: Step) {
    const targetId = parent.next?.[index];
    const target = targetId
      ? b.nodes.find((n) => n.id === targetId)
      : undefined;
    if (target) {
      jump(target);
      return;
    }
    void advance(option, parent, false, index);
  }

  /** 自由行动：同一父节点下重复提交相同文本时走缓存，零请求。 */
  function submitFreeAction(raw: string, parent: Step) {
    const action = raw.trim();
    if (!action) return;
    const cachedId = parent.actionNext?.[action];
    const cached = cachedId
      ? b.nodes.find((n) => n.id === cachedId)
      : undefined;
    if (cached) {
      jump(cached);
      return;
    }
    void advance(action, parent, true);
  }

  // 键盘快捷键：数字 1-9 选选项，Esc 回退一步；输入框聚焦时不拦截。
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (view !== "play" || pending || !p || p.end !== "play") return;
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (el.tagName === "INPUT" ||
          el.tagName === "TEXTAREA" ||
          el.tagName === "SELECT" ||
          el.isContentEditable)
      ) {
        return;
      }
      if (e.key === "Escape" && p.parent) {
        const parentNode = b.nodes.find((n) => n.id === p.parent);
        if (parentNode) jump(parentNode);
        return;
      }
      if (/^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1;
        const option = p.options[i];
        if (option) chooseOption(option, i, p);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, pending, p?.id, b.nodes]);

  /** 通关/跨篇按钮：预制 clear 节点直接进入下一篇 root，不调用模型。 */
  function continueFromClear(parent: Step) {
    const targetId = parent.next?.[0];
    const target = targetId
      ? b.nodes.find((n) => n.id === targetId)
      : undefined;
    if (target) {
      jump(target);
      return;
    }
    void advance("继承结局，进入下一篇", parent);
  }

  /* ---------------------------- 自动剧场模式逻辑 ---------------------------- */

  function toggleTheater() {
    if (theater) {
      setTheater(false);
      return;
    }
    // 开启即写入成就统计标记（仅本机 localStorage）。
    try {
      localStorage.setItem(THEATER_USED_KEY, "1");
    } catch {
      /* localStorage 不可用时忽略，不影响播放 */
    }
    setTheaterHint("");
    setTypedCount(0);
    setTheater(true);
  }

  // 速度偏好持久化 fork-theater-speed。
  useEffect(() => {
    try {
      localStorage.setItem(THEATER_SPEED_KEY, theaterSpeed);
    } catch {
      /* ignore */
    }
  }, [theaterSpeed]);

  // 切换节点（含自动/手动跳转）时重置打字进度与暂停提示。
  useEffect(() => {
    setTypedCount(0);
    setTheaterHint("");
  }, [p?.id]);

  // 打字机：剧场模式下按中文字符逐字推进；速度切换不打断当前节点已打出的进度。
  // interval 在依赖变更/关闭剧场/组件卸载时由 cleanup 统一清理。
  useEffect(() => {
    if (!theater || !p) return;
    const total = Array.from(p.scene).length;
    const timer = window.setInterval(() => {
      setTypedCount((c) => {
        if (c >= total) {
          window.clearInterval(timer);
          return total;
        }
        return c + 1;
      });
    }, THEATER_CONF[theaterSpeed].charMs);
    return () => window.clearInterval(timer);
  }, [theater, p, theaterSpeed]);

  // 自动推进：打字结束 → 按当前速度停留 → 复用现有 chooseOption 选择
  // 「第一个真实可见且可点击」的选项；结局节点自动关闭剧场，结局流程完全保持原样。
  useEffect(() => {
    if (!theater || !p) return;
    if (p.end !== "play") {
      setTheater(false);
      return;
    }
    // 流式生成中 / 整本剧本水合中：等待，绝不触发自动选择或网络请求。
    if (pending || hydrating) return;
    const total = Array.from(p.scene).length;
    if (typedCount < total) return; // 打字尚未完成。

    const dwellMs = THEATER_CONF[theaterSpeed].dwellMs;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const root = scrollBox.current;
      const buttons = root
        ? Array.from(
            root.querySelectorAll<HTMLButtonElement>(".options .option"),
          )
        : [];
      // 以真实可见、未禁用、有布局尺寸的选项为准（隐藏/禁用选项不选）。
      const target = buttons.find((el) => {
        if (el.disabled) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        return el.offsetParent !== null;
      });
      if (!target) {
        // 选项尚未渲染/正在加载：不做任何点击，等下一次状态变化后重新计时。
        setTheaterHint("选项加载中，请稍候…");
        return;
      }
      const attr = target.getAttribute("data-option-index");
      const idx =
        attr !== null && Number.isInteger(Number(attr))
          ? Number(attr)
          : buttons.indexOf(target);
      const option = p.options[idx];
      if (option === undefined) {
        setTheaterHint("请手动选择");
        return;
      }
      // 安全闸：自动选择只走本地即时分支——体验剧本走本地 demoTurn 引擎，
      // 普通书仅当该选项已固化路由到本机节点时才点击；否则暂停并提示手动选择，
      // 绝不因自动播放触发真实 AI 网络请求。
      const localRoute =
        demo ||
        (() => {
          const tid = p.next?.[idx];
          return Boolean(tid && b.nodes.some((n) => n.id === tid));
        })();
      if (!localRoute) {
        setTheaterHint("该分支需要 AI 生成，请手动选择");
        return;
      }
      setTheaterHint("");
      // 复用现有选项处理函数（内部已包含固化跳转/兜底生成的完整调用链）。
      chooseOption(option, idx, p);
    }, dwellMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // chooseOption 为组件内函数声明（每次渲染重建），其行为只依赖下列响应式数据。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    theater,
    p,
    pending,
    hydrating,
    typedCount,
    theaterSpeed,
    demo,
    b.nodes,
  ]);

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

  // 剧场打字机的渲染派生值（关闭剧场时 article 直接渲染完整 p.scene，与旧行为一致）。
  const theaterChars = theater && p ? Array.from(p.scene) : [];
  const theaterTotal = theaterChars.length;
  const theaterText = theaterChars.slice(0, typedCount).join("");
  const theaterTyping = Boolean(theater && p && typedCount < theaterTotal);
  const theaterDwelling = Boolean(
    theater &&
      p &&
      p.end === "play" &&
      !pending &&
      !hydrating &&
      !theaterTyping,
  );

  // 烘焙书的预制入口（无 parent 的 baked 根节点），供“回到主线起点”使用。
  const bakedEntry = b.nodes.find((n) => n.baked && !n.parent);

  // 时间线分组：预制主线按篇分组；每条自定义行动 lane 独立成组；
  // 无 lane 的旧游玩节点（早期 AI 试玩/体验书之外的遗留）归入旧记录。
  const laneGroups = (() => {
    if (!b.nodes.some((n) => n.lane || n.baked)) return null;
    const canon = b.nodes.filter((n) => n.lane === CANON_LANE);
    const laneOrder: string[] = [];
    for (const n of b.nodes) {
      if (n.lane && n.lane !== CANON_LANE && !laneOrder.includes(n.lane)) {
        laneOrder.push(n.lane);
      }
    }
    const custom = laneOrder.map((lane) => ({
      lane,
      nodes: b.nodes.filter((n) => n.lane === lane),
    }));
    const legacy = b.nodes.filter((n) => !n.lane && !n.baked);
    return { canon, custom, legacy };
  })();

  const renderTimelineNode = (node: Step) => (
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
        {node.lane && node.lane !== CANON_LANE ? " · 自定义支线" : ""}
        {node.end === "dead"
          ? " · 死亡"
          : node.end === "clear"
            ? " · 结局"
            : ""}
      </small>
    </button>
  );

  return (
    <div
      className="reader"
      data-theme={prefs.theme}
      style={
        {
          "--read-size": `${prefs.fontSize}px`,
          "--read-lh": prefs.lineHeight,
        } as CSSProperties
      }
    >
      {hydrating && (
        <div className="hydrateGate" role="status" aria-live="polite">
          <Loader2 className="spin" size={30} />
          <p>正在装入完整剧本…</p>
        </div>
      )}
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
              ["search", "搜索", Search],
              ["info", "篇章", Sparkles],
              ["history", "时间线", Clock3],
              ["graph", "图谱", Workflow],
              ["gallery", "图鉴", Trophy],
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
              {theater && p && (
                <div
                  className="theaterBar"
                  data-testid="theater-bar"
                  role="status"
                  aria-live="polite"
                >
                  <span
                    className={
                      "theaterDot" + (theaterDwelling ? " dwell" : "")
                    }
                  />
                  <b className="theaterBarName">剧场播放中</b>
                  <span
                    className="theaterSpeeds"
                    role="group"
                    aria-label="剧场播放速度"
                  >
                    {(
                      [
                        ["slow", "慢"],
                        ["normal", "标准"],
                        ["fast", "快"],
                      ] as Array<[TheaterSpeed, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        data-speed={id}
                        className={
                          "theaterSpeedBtn" +
                          (theaterSpeed === id ? " on" : "")
                        }
                        aria-pressed={theaterSpeed === id}
                        onClick={() => setTheaterSpeed(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </span>
                  <span
                    className={
                      "theaterHint" + (theaterHint ? " show" : "")
                    }
                  >
                    {theaterHint || "打完字将自动选择第一个可见选项"}
                  </span>
                  <button
                    type="button"
                    className="theaterExit"
                    data-testid="theater-exit"
                    onClick={() => setTheater(false)}
                    title="退出自动剧场，恢复手动阅读"
                  >
                    <X size={14} />
                    退出剧场
                  </button>
                  <span
                    className="theaterProgressTrack"
                    data-testid="theater-progress"
                  >
                    {theaterDwelling && (
                      <i
                        key={`${p.id}-${theaterSpeed}-${typedCount}`}
                        className="theaterProgressRun"
                        style={{
                          animationDuration: `${THEATER_CONF[theaterSpeed].dwellMs}ms`,
                        }}
                      />
                    )}
                  </span>
                </div>
              )}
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
                    {p.lane === CANON_LANE ? (
                      <span className="laneTag canon">预制主线</span>
                    ) : p.lane ? (
                      <span className="laneTag custom">自定义支线</span>
                    ) : null}
                    <span>{p.role}</span>
                    <span className="muted">节点 #{index.get(p.id)}</span>
                    <span className="saved">已自动保存</span>
                    <button
                      type="button"
                      className={
                        "theaterToggle" + (theater ? " on" : "")
                      }
                      data-testid="theater-toggle"
                      aria-pressed={theater}
                      onClick={toggleTheater}
                      title={
                        theater
                          ? "退出自动剧场模式"
                          : "进入自动剧场：打字机播放并自动选择第一个选项"
                      }
                    >
                      <Clapperboard size={14} />
                      剧场模式
                    </button>
                    <button
                      type="button"
                      className={`speakBtn${speaking ? " on" : ""}`}
                      onClick={toggleSpeak}
                      title={speaking ? "停止朗读" : "朗读当前场景（本机语音，不耗 API）"}
                    >
                      {speaking ? <Square size={14} /> : <Volume2 size={14} />}
                      {speaking ? "停止" : "朗读"}
                    </button>
                  </div>
                  {trail.map((node) => (
                    <p className="past" key={node.id}>
                      {node.scene}
                    </p>
                  ))}
                  <article className="scene">
                    {theater ? theaterText : p.scene}
                    {theaterTyping && (
                      <span className="twCaret" aria-hidden="true" />
                    )}
                  </article>

                  {pending ? (
                    <Generating
                      label="正在书写你的选择带来的后果"
                      preview={streamPreview}
                    />
                  ) : p.end === "play" ? (
                    <>
                      <div className="options">
                        {p.options.map((option, i) => (
                          <button
                            className="option"
                            key={i}
                            data-option-index={i}
                            style={{ animationDelay: `${i * 70}ms` }}
                            onClick={() => chooseOption(option, i, p)}
                          >
                            <span className="no">
                              {String(i + 1).padStart(2, "0")}
                            </span>
                            <span>{option}</span>
                          </button>
                        ))}
                      </div>
                      {p.baked && p.next?.length ? (
                        <small className="instantHint">
                          预制分支 · 点选项即时推进、不调用模型；在下方自拟行动会另开一条不与主线重合的支线
                        </small>
                      ) : null}
                      {!demo && (
                        <form
                          className="freeAction"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (input.trim()) submitFreeAction(input, p);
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
                      <div className="row endingActions">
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
                        <button
                          className="light"
                          onClick={() => downloadShareCard(p)}
                        >
                          <Share2 size={16} />
                          保存结局卡
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="ending">
                      <Sparkles />
                      <div>
                        <h2>本篇结局</h2>
                        <p>这一篇已经落定，它的结果会成为下一篇的起点。</p>
                      </div>
                      {nextArc || p.next?.[0] ? (
                        <button
                          className="red"
                          onClick={() => continueFromClear(p)}
                        >
                          继承结局，进入「{nextArc?.title ?? "下一段旅程"}」
                        </button>
                      ) : remain > 0 ? (
                        <div className="row endingActions">
                          <button
                            className="red"
                            onClick={prepOne}
                            disabled={!!activePrep}
                          >
                            {activePrep
                              ? "正在解析…"
                              : "只解析下一批（省额度）"}
                          </button>
                          <button className="light" onClick={startPrep}>
                            解析全书剩余 {remain} 章
                          </button>
                        </div>
                      ) : demo ? (
                        <small>体验剧本到此结束，可在时间线里尝试其他分支。</small>
                      ) : (
                        <small>全书完。打开图鉴或时间线，可以探索其他结局。</small>
                      )}
                      <button
                        className="light shareEnding"
                        onClick={() => downloadShareCard(p)}
                      >
                        <Share2 size={16} />
                        保存结局卡
                      </button>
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

          {view === "search" && (
            <SearchView
              book={b}
              onOpenChapter={(i) => {
                setChapter(i);
                setView("read");
              }}
              onJumpNode={jump}
            />
          )}

          {view === "graph" && (
            <GraphView book={b} currentId={p?.id} onJumpNode={jump} />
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
                        onClick={() =>
                          bakedEntry
                            ? jump(bakedEntry)
                            : advance("进入故事")
                        }
                        disabled={pending}
                      >
                        {bakedEntry
                          ? "回到预制主线起点"
                          : p
                            ? "开始一条新路线"
                            : "开始游玩"}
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
                        onClick={config.key ? prepOne : settings}
                        title="只解析第一批，能进入第一篇游玩即可，最省额度"
                      >
                        {activePrep
                          ? "正在解析…"
                          : config.key
                            ? "只解析第一批（省额度）"
                            : "先配置 API"}
                      </button>
                      <button
                        className="light"
                        disabled={!b.chapters.length || !!activePrep}
                        onClick={startPrep}
                        title="连续解析全书所有批次"
                      >
                        解析全书
                      </button>
                      <button className="light" onClick={settings}>
                        模型 · {config.model || "未配置"}
                      </button>
                    </div>
                    <small>
                      建议先只解析第一批：第一篇即可游玩，后续在结局页或本页按需续解析。
                      每批约 1.8 万字符，按原文估算产生模型用量；随时可以暂停，下次继续。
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

              <section className="card">
                <div className="cardHead">
                  <h3>阅读设置</h3>
                  <small>仅保存在本机</small>
                </div>
                <label className="prefLine">
                  <span>正文字号 · {prefs.fontSize}px</span>
                  <input
                    type="range"
                    min={15}
                    max={22}
                    step={1}
                    value={prefs.fontSize}
                    onChange={(e) =>
                      setPrefs((prev) => ({
                        ...prev,
                        fontSize: Number(e.target.value),
                      }))
                    }
                  />
                </label>
                <label className="prefLine">
                  <span>行距 · {prefs.lineHeight.toFixed(1)}</span>
                  <input
                    type="range"
                    min={1.6}
                    max={2.3}
                    step={0.1}
                    value={prefs.lineHeight}
                    onChange={(e) =>
                      setPrefs((prev) => ({
                        ...prev,
                        lineHeight: Number(e.target.value),
                      }))
                    }
                  />
                </label>
                <div className="row themeRow">
                  {(
                    [
                      ["paper", "纸白"],
                      ["sepia", "米黄"],
                      ["dark", "夜间"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={`light themeChip${prefs.theme === id ? " active" : ""}`}
                      onClick={() =>
                        setPrefs((prev) => ({ ...prev, theme: id }))
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <small>对剧情正文与原文页同时生效；快捷键：数字键 1-9 选项，Esc 回退。</small>
              </section>
            </div>
          )}

          {view === "gallery" && (
            <div className="galleryView">
              {(() => {
                const bakedEndings = b.nodes.filter(
                  (n) =>
                    n.baked && (n.end === "dead" || n.end === "clear"),
                );
                const knownIds = new Set(endings.map((e) => e.nodeId));
                const locked = bakedEndings.filter(
                  (n) => !knownIds.has(n.id),
                );
                const total = bakedEndings.length || endings.length;
                const pct = total
                  ? Math.round((endings.length / total) * 100)
                  : 0;
                return (
                  <>
                    <section className="card galleryHeadCard">
                      <div className="cardHead">
                        <h3>结局图鉴</h3>
                        <small>
                          {endings.length}
                          {bakedEndings.length
                            ? ` / ${bakedEndings.length}`
                            : ""}{" "}
                          个已收集
                        </small>
                      </div>
                      {bakedEndings.length > 0 && (
                        <div className="galleryMeter">
                          <i style={{ width: `${pct}%` }} />
                        </div>
                      )}
                      <p className="muted">
                        抵达陨落或通关节点会自动收录，记录仅保存在本机浏览器。
                        点击已收集卡片可直接回到结局现场。
                      </p>
                    </section>
                    <div className="endingGrid">
                      {endings.map((rec) => {
                        const node = b.nodes.find(
                          (n) => n.id === rec.nodeId,
                        );
                        return (
                          <button
                            type="button"
                            key={rec.nodeId}
                            className={`endingCard ${rec.kind}`}
                            disabled={!node}
                            onClick={() => node && jump(node)}
                            title={node ? "回到结局现场" : "节点不在当前书中"}
                          >
                            <span className="ecIcon">
                              {rec.kind === "dead" ? (
                                <Skull size={22} />
                              ) : (
                                <Sparkles size={22} />
                              )}
                            </span>
                            <b>{rec.title}</b>
                            <small className="ecAction">{rec.action}</small>
                            <small className="ecDate">
                              {new Date(rec.at).toLocaleString("zh-CN", {
                                month: "2-digit",
                                day: "2-digit",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </small>
                          </button>
                        );
                      })}
                      {locked.map((n) => (
                        <div className="endingCard locked" key={n.id}>
                          <span className="ecIcon">
                            <Trophy size={22} />
                          </span>
                          <b>尚未发现的结局</b>
                          <small>
                            第 {n.arc + 1} 篇 ·{" "}
                            {n.end === "dead" ? "陨落分支" : "通关结局"}
                          </small>
                          <small className="ecLockHint">
                            回到剧情，换一个选择试试
                          </small>
                        </div>
                      ))}
                    </div>
                    {!endings.length && !locked.length && (
                      <p className="muted">
                        还没有任何结局。去剧情里走到陨落或通关，结局会出现在这里。
                      </p>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {view === "history" && (
            <div className="historyView">
              <p className="muted">
                点击任意节点回到当时的现场。从旧节点重新行动会保留两条路线。
              </p>
              {laneGroups ? (
                <div className="laneGroups">
                  <section className="laneSection">
                    <h4 className="laneHead canon">
                      预制主线
                      <small>构建时写好的分支树 · 选项即时推进</small>
                    </h4>
                    {b.arcs.map((arc, ai) => {
                      const nodes = laneGroups.canon.filter(
                        (n) => n.arc === ai,
                      );
                      if (!nodes.length) return null;
                      const deadCount = nodes.filter(
                        (n) => n.end === "dead",
                      ).length;
                      return (
                        <div className="laneArc" key={ai}>
                          <h5>
                            第 {ai + 1} 篇 · {arc.title}
                            <small>
                              {nodes.length} 个节点
                              {deadCount ? ` · ${deadCount} 个死亡分支` : ""}
                            </small>
                          </h5>
                          <div className="timeline">
                            {nodes.map(renderTimelineNode)}
                          </div>
                        </div>
                      );
                    })}
                  </section>

                  {laneGroups.custom.map((g) => {
                    const root = g.nodes[0];
                    return (
                      <section className="laneSection" key={g.lane}>
                        <h4 className="laneHead custom">
                          自定义支线
                          <small>
                            始于：{root.action.slice(0, 18)}
                            {root.action.length > 18 ? "…" : ""} ·{" "}
                            {g.nodes.length} 个节点 · AI 生成
                          </small>
                        </h4>
                        <div className="timeline">
                          {g.nodes.map(renderTimelineNode)}
                        </div>
                      </section>
                    );
                  })}

                  {laneGroups.legacy.length > 0 && (
                    <section className="laneSection">
                      <h4 className="laneHead legacy">
                        旧游玩记录
                        <small>升级前由 AI 生成的节点，仍可跳转</small>
                      </h4>
                      <div className="timeline">
                        {laneGroups.legacy.map(renderTimelineNode)}
                      </div>
                    </section>
                  )}
                </div>
              ) : b.nodes.length ? (
                <div className="timeline">
                  {b.nodes.map(renderTimelineNode)}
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
          {bookUsage > 0 && (
            <div className="card usageSide">
              <div className="cardHead">
                <h3>本书用量</h3>
                <small>本机统计</small>
              </div>
              <p className="usageBig">
                {bookUsage.toLocaleString()}
                <small> tokens</small>
              </p>
              <p className="muted">
                选项与自由行动再次选择已生成分支时零请求；重复阅读不消耗额度。
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
