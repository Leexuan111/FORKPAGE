import { usageTable, type UsageRecord } from "./db";
import type { Config } from "./types";

export type UsageKind = UsageRecord["kind"];
export type UsageMeta = { kind: UsageKind; bookId?: string };

/** 写入一次用量；统计属于旁路能力，任何失败都不得影响主流程 */
export function recordUsage(rec: Omit<UsageRecord, "id" | "ts"> & { ts?: number }) {
  try {
    void usageTable.add({ ts: Date.now(), ...rec }).catch(() => {});
  } catch {
    /* IndexedDB 不可用时静默 */
  }
}

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** 今日已消耗的总 token */
export async function todayUsed(): Promise<number> {
  try {
    const rows = await usageTable.where("ts").aboveOrEqual(startOfToday()).toArray();
    return rows.reduce((a, r) => a + (r.total || 0), 0);
  } catch {
    return 0;
  }
}

/** 请求前的软预算闸：仅对计费生成类调用生效，test 连接不受限 */
export async function assertBudget(config: Config, meta?: UsageMeta) {
  const limit = Number(config.dailyTokenLimit) || 0;
  if (!limit || !meta || meta.kind === "test") return;
  const used = await todayUsed();
  if (used >= limit) {
    throw new Error(
      `今日模型用量已达设定上限 ${limit.toLocaleString()} tokens（已用 ${used.toLocaleString()}）。可在「模型设置 → 用量与预算」中调整上限或清零统计。`,
    );
  }
}

export type UsageSummary = {
  today: number;
  week: number;
  total: number;
  requests: number;
  byKind: Record<UsageKind, number>;
};

const emptyByKind = (): Record<UsageKind, number> => ({
  turn: 0,
  prepare: 0,
  create: 0,
  test: 0,
});

export async function getUsageSummary(): Promise<UsageSummary> {
  const fallback: UsageSummary = {
    today: 0,
    week: 0,
    total: 0,
    requests: 0,
    byKind: emptyByKind(),
  };
  try {
    const rows = await usageTable.toArray();
    const todayStart = startOfToday();
    const weekStart = todayStart - 6 * 86400000;
    const byKind = emptyByKind();
    let today = 0,
      week = 0,
      total = 0;
    for (const r of rows) {
      const t = r.total || 0;
      total += t;
      if (r.ts >= todayStart) today += t;
      if (r.ts >= weekStart) week += t;
      byKind[r.kind] = (byKind[r.kind] || 0) + 1;
    }
    return { today, week, total, requests: rows.length, byKind };
  } catch {
    return fallback;
  }
}

export async function getBookUsage(bookId: string): Promise<number> {
  try {
    const rows = await usageTable.where("bookId").equals(bookId).toArray();
    return rows.reduce((a, r) => a + (r.total || 0), 0);
  } catch {
    return 0;
  }
}

export async function clearUsage(): Promise<void> {
  await usageTable.clear();
}
