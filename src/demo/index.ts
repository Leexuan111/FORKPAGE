import type { Book, Step, Turn } from "../types";
import type { Demo } from "./types";
import { demo0 } from "./demo0";
import { demo1 } from "./demo1";
import { demo2 } from "./demo2";

const demosData: Demo[] = [demo0, demo1, demo2];

function toBook(d: Demo, cover: number): Book {
  return {
    id: d.id,
    title: d.title,
    cover,
    roles: d.roles,
    rules: d.rules,
    source: "体验",
    updated: 0,
    nodes: [],
    chapters: d.arcs.map((a) => ({ title: a.title, text: a.chapter })),
    arcs: d.arcs.map((a, i) => ({
      title: a.title,
      start: i,
      summary: a.summary,
    })),
    prepared: d.arcs.length,
  };
}

export const demos: Book[] = demosData.map((d, i) => toBook(d, i));

export function isDemo(book: Book) {
  return book.source === "体验";
}

/**
 * 成就报告口径：统计三本体验剧本固定树中带 dead/clear 结果的节点总数
 * （含陨落与通关/过场节点）。纯本地数据遍历，不触发任何网络请求。
 */
export function countDemoEndings(): number {
  return demosData.reduce(
    (sum, d) =>
      sum +
      Object.values(d.nodes).filter(
        (n) => n.result === "dead" || n.result === "clear",
      ).length,
    0,
  );
}

function turnFrom(
  demo: Demo,
  book: Book,
  id: string,
  stats: number[],
): Turn {
  const node = demo.nodes[id];
  if (!node) throw new Error("体验剧本缺少节点：" + id);
  return {
    scene: node.scene,
    options: node.choices?.map((c) => c.label) ?? [],
    stats,
    memory: `${demo.title} · ${demo.arcs[node.arc].title}`,
    end: node.result ?? "play",
    arc: node.arc,
    point: id,
  };
}

export function demoTurn(
  book: Book,
  parent: Step | undefined,
  action: string,
): Turn {
  const demo = demosData.find((d) => d.id === book.id);
  if (!demo) throw new Error("未找到体验剧本");
  const initial = book.rules.map((r) => r.initial);
  const clamp = (values: number[]) =>
    values.map((v, i) => Math.max(0, Math.min(book.rules[i].max, v)));
  if (!parent) return turnFrom(demo, book, demo.start, initial);
  const current = demo.nodes[parent.point ?? demo.start];
  const stats = clamp(parent.stats);
  if (parent.end === "clear") {
    if (!current?.nextArc) return turnFrom(demo, book, parent.point!, stats);
    return turnFrom(demo, book, current.nextArc, stats);
  }
  const choice =
    current.choices?.find((c) => c.label === action.trim()) ??
    current.choices?.[0];
  if (!choice) throw new Error("该节点已经没有可选行动");
  const next = choice.delta
    ? clamp(stats.map((v, i) => v + (choice.delta![i] ?? 0)))
    : stats;
  return turnFrom(demo, book, choice.next, next);
}

export type { Demo };
