import type { Book, Step } from "./types";

// 结局图鉴：按书记录已抵达的 dead / clear 节点，存 localStorage。
// 同一节点只记录一次；数据仅本机保存，不随书 JSON 导出。

export type EndingKind = "dead" | "clear";

export type EndingRecord = {
  nodeId: string;
  kind: EndingKind;
  arc: number;
  title: string;
  action: string;
  at: number;
};

const KEY = "fork-endings-v1";

type Store = Record<string, EndingRecord[]>;

function readStore(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Store;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStore(store: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    /* 隐私模式/配额不足时静默 */
  }
}

/** 抵达结局节点时入库；返回该书最新记录列表。 */
export function recordEnding(book: Book, node: Step): EndingRecord[] {
  if (node.end !== "dead" && node.end !== "clear") return getEndings(book.id);
  const store = readStore();
  const list = store[book.id] ?? [];
  if (list.some((e) => e.nodeId === node.id)) return list;
  const arcTitle = book.arcs[node.arc]?.title ?? `第 ${node.arc + 1} 篇`;
  list.unshift({
    nodeId: node.id,
    kind: node.end,
    arc: node.arc,
    title: node.end === "dead" ? `${arcTitle} · 陨落` : `${arcTitle} · 结局`,
    action: node.action,
    at: Date.now(),
  });
  store[book.id] = list;
  writeStore(store);
  return list;
}

export function getEndings(bookId: string): EndingRecord[] {
  return readStore()[bookId] ?? [];
}

export function endingCount(bookId: string): number {
  return getEndings(bookId).length;
}

/** 书架卡片用：一次读取所有书的收集数。 */
export function allEndingCounts(): Record<string, number> {
  const store = readStore();
  return Object.fromEntries(
    Object.entries(store).map(([id, list]) => [id, list.length]),
  );
}

/** 成就报告用：扁平化读取全部书的结局记录，按抵达时间倒序。 */
export function getAllEndings(): EndingRecord[] {
  const store = readStore();
  return Object.values(store)
    .flat()
    .sort((a, b) => b.at - a.at);
}
