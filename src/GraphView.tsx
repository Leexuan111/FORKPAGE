import { useEffect, useMemo, useRef, useState } from "react";
import {
  LocateFixed,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Book, Step } from "./types";

/**
 * 轻量分支图谱：以 parent 关系做朴素树布局（DFS 叶序分配 x、深度分配 y），
 * 实线为父子继承，虚线为选项/行动缓存指向的跨节点关联。
 * 不引入图形库；点击圆点只选中并显示浮卡，「回到此节点」才真正跳转。
 */

type Pos = { x: number; y: number };
const X_STEP = 210;
const Y_STEP = 118;
const PAD_X = 72;
const PAD_Y = 58;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 1.6;

const END_LABEL: Record<Step["end"], string> = {
  play: "进行中",
  dead: "陨落",
  clear: "通关",
};

function verticalPath(a: Pos, b: Pos): string {
  const my = (a.y + b.y) / 2;
  return `M ${a.x} ${a.y} C ${a.x} ${my}, ${b.x} ${my}, ${b.x} ${b.y}`;
}

export function GraphView({
  book,
  currentId,
  onJumpNode,
}: {
  book: Book;
  currentId?: string;
  onJumpNode: (node: Step) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const layout = useMemo(() => {
    const nodes = book.nodes;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const children = new Map<string, Step[]>();
    const roots: Step[] = [];
    for (const n of nodes) {
      if (n.parent && byId.has(n.parent)) {
        const arr = children.get(n.parent) ?? [];
        arr.push(n);
        children.set(n.parent, arr);
      } else {
        roots.push(n);
      }
    }

    const pos = new Map<string, Pos>();
    let leaf = 0;
    const visit = (n: Step, depth: number, stack: Set<string>) => {
      if (pos.has(n.id) || stack.has(n.id)) return;
      stack.add(n.id);
      const kids = children.get(n.id) ?? [];
      if (!kids.length) {
        pos.set(n.id, {
          x: PAD_X + leaf * X_STEP,
          y: PAD_Y + depth * Y_STEP,
        });
        leaf++;
      } else {
        kids.forEach((k) => visit(k, depth + 1, stack));
        const xs = kids.map((k) => pos.get(k.id)?.x ?? 0);
        pos.set(n.id, {
          x: (Math.min(...xs) + Math.max(...xs)) / 2,
          y: PAD_Y + depth * Y_STEP,
        });
      }
    };
    roots.forEach((r) => visit(r, 0, new Set()));
    // 环保护或孤岛：把尚未布局的节点各自作为根再排一次。
    for (const n of nodes)
      if (!pos.has(n.id)) visit(n, 0, new Set());

    let width = 0;
    let height = 0;
    for (const p of pos.values()) {
      width = Math.max(width, p.x);
      height = Math.max(height, p.y);
    }
    return { pos, byId, width: width + PAD_X, height: height + PAD_Y };
  }, [book.nodes]);

  const edges = useMemo(() => {
    const solid: Array<[string, string]> = [];
    const dashed: Array<[string, string]> = [];
    const seen = new Set<string>();
    const add = (from: string, to: string, dash: boolean) => {
      const key = `${from}->${to}`;
      if (seen.has(key)) return;
      seen.add(key);
      (dash ? dashed : solid).push([from, to]);
    };
    for (const n of book.nodes) {
      if (n.parent && layout.pos.has(n.parent) && layout.pos.has(n.id))
        add(n.parent, n.id, false);
      const targets = [
        ...(n.next ?? []),
        ...Object.values(n.actionNext ?? {}),
      ].filter((x): x is string => !!x);
      for (const t of targets) {
        if (!layout.pos.has(t) || !layout.pos.has(n.id)) continue;
        // 已用父子实线表达的关系不重复画虚线。
        if (layout.byId.get(t)?.parent === n.id) continue;
        add(n.id, t, true);
      }
    }
    return { solid, dashed };
  }, [book.nodes, layout]);

  const recenter = () => {
    const el = scrollRef.current;
    const cur = currentId ? layout.pos.get(currentId) : undefined;
    if (!el || !cur) return;
    el.scrollTo({
      left: Math.max(0, cur.x * zoom - el.clientWidth / 2),
      top: Math.max(0, cur.y * zoom - el.clientHeight / 2),
      behavior: "smooth",
    });
  };

  // 首次挂载时把当前节点滚动到视口中央（仅一次，避免缩放时抢滚动）。
  useEffect(() => {
    const el = scrollRef.current;
    const cur = currentId ? layout.pos.get(currentId) : undefined;
    if (el && cur) {
      el.scrollLeft = Math.max(0, cur.x - el.clientWidth / 2);
      el.scrollTop = Math.max(0, cur.y - el.clientHeight / 2);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = selectedId
    ? book.nodes.find((n) => n.id === selectedId)
    : undefined;
  const clampZoom = (z: number) =>
    Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(z.toFixed(2))));
  const pathFor = (from: string, to: string) =>
    verticalPath(layout.pos.get(from)!, layout.pos.get(to)!);

  return (
    <div className="graphView">
      <div className="graphToolbar">
        <span className="graphLegend">
          <i className="lgDot lgCurrent" />
          当前
          <i className="lgDot end-play" />
          进行中
          <i className="lgDot end-dead" />
          陨落
          <i className="lgDot end-clear" />
          通关
        </span>
        <span className="graphZoom">
          <button
            type="button"
            className="ghost"
            aria-label="缩小"
            disabled={zoom <= MIN_ZOOM}
            onClick={() => setZoom((z) => clampZoom(z - 0.15))}
          >
            <ZoomOut size={16} />
          </button>
          <b>{Math.round(zoom * 100)}%</b>
          <button
            type="button"
            className="ghost"
            aria-label="放大"
            disabled={zoom >= MAX_ZOOM}
            onClick={() => setZoom((z) => clampZoom(z + 0.15))}
          >
            <ZoomIn size={16} />
          </button>
          <button
            type="button"
            className="ghost"
            aria-label="定位当前节点"
            title="回到当前节点位置"
            onClick={recenter}
          >
            <LocateFixed size={16} />
          </button>
        </span>
      </div>

      <div className="graphWrap">
        <div className="graphScroll" ref={scrollRef}>
          {book.nodes.length === 0 ? (
            <div className="graphEmpty">
              还没有任何分支节点。先回到「剧情」做出第一个选择吧。
            </div>
          ) : (
            <svg
              className="graphSvg"
              width={layout.width * zoom}
              height={layout.height * zoom}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              role="img"
              aria-label="分支图谱"
            >
              <g className="graphEdges">
                {edges.solid.map(([from, to]) => (
                  <path
                    key={`s-${from}-${to}`}
                    d={pathFor(from, to)}
                    className="edgeSolid"
                  />
                ))}
                {edges.dashed.map(([from, to]) => (
                  <path
                    key={`d-${from}-${to}`}
                    d={pathFor(from, to)}
                    className="edgeDash"
                  />
                ))}
              </g>
              <g className="graphNodes">
                {book.nodes.map((n) => {
                  const p = layout.pos.get(n.id);
                  if (!p) return null;
                  const isCurrent = n.id === currentId;
                  const isSelected = n.id === selectedId;
                  return (
                    <g
                      key={n.id}
                      transform={`translate(${p.x},${p.y})`}
                      className={`gNode end-${n.end}${isCurrent ? " current" : ""}${
                        isSelected ? " selected" : ""
                      }`}
                      onClick={() => setSelectedId(n.id)}
                    >
                      {isCurrent && <circle className="graphPulse" r={13} />}
                      <circle className="nodeHit" r={18} />
                      <circle className="nodeDot" r={8} />
                      <title>{`${n.action || "开篇场景"}｜${END_LABEL[n.end]}｜第 ${
                        n.arc + 1
                      } 篇`}</title>
                    </g>
                  );
                })}
              </g>
            </svg>
          )}
        </div>

        {selected && (
          <div className="graphCard">
            <div className="graphCardHead">
              <b>{selected.action || "开篇场景"}</b>
              <button
                type="button"
                className="ghost"
                aria-label="关闭节点卡片"
                onClick={() => setSelectedId(null)}
              >
                <X size={15} />
              </button>
            </div>
            <p>
              {selected.scene.slice(0, 120)}
              {selected.scene.length > 120 ? "…" : ""}
            </p>
            <div className="graphCardMeta">
              <i className={`hitTag end-${selected.end}`}>
                {END_LABEL[selected.end]}
              </i>
              <i className="hitTag">第 {selected.arc + 1} 篇</i>
              {selected.baked && <i className="hitTag">预制</i>}
            </div>
            <button
              type="button"
              className="red graphJump"
              onClick={() => onJumpNode(selected)}
            >
              <Undo2 size={15} /> 回到此节点
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
