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

export type DailyUsage = {
  /** 本地自然日 YYYY-MM-DD */
  date: string;
  /** 展示用 M/D */
  label: string;
  total: number;
  requests: number;
};

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;

/** 最近 days 个自然日（含今天）的用量，零消费日补零，保证图表柱数固定。 */
export async function getUsageDaily(days = 14): Promise<DailyUsage[]> {
  const todayStart = startOfToday();
  const start = todayStart - (days - 1) * 86400000;
  const buckets = new Map<string, DailyUsage>();
  for (let i = 0; i < days; i++) {
    const d = new Date(start + i * 86400000);
    const date = dayKey(d);
    buckets.set(date, {
      date,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      total: 0,
      requests: 0,
    });
  }
  try {
    const rows = await usageTable.where("ts").aboveOrEqual(start).toArray();
    for (const r of rows) {
      const bucket = buckets.get(dayKey(new Date(r.ts)));
      if (bucket) {
        bucket.total += r.total || 0;
        bucket.requests += 1;
      }
    }
  } catch {
    /* 返回零填充序列 */
  }
  return [...buckets.values()];
}

export type BookUsageRow = {
  /** 空字符串表示无书籍归属（测试连接/原创等） */
  bookId: string;
  total: number;
  requests: number;
};

/** 按书籍聚合 token 与请求数，按 total 倒序。 */
export async function getUsageByBook(): Promise<BookUsageRow[]> {
  const map = new Map<string, BookUsageRow>();
  try {
    const rows = await usageTable.toArray();
    for (const r of rows) {
      const key = r.bookId ?? "";
      const row = map.get(key) ?? { bookId: key, total: 0, requests: 0 };
      row.total += r.total || 0;
      row.requests += 1;
      map.set(key, row);
    }
  } catch {
    return [];
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export async function getAllUsage() {
  try {
    return await usageTable.orderBy("ts").toArray();
  } catch {
    return [];
  }
}

const KIND_LABEL: Record<UsageKind, string> = {
  turn: "游玩",
  prepare: "解析",
  create: "创作",
  test: "测试",
};

function csvCell(value: unknown): string {
  const s = value === undefined || value === null ? "" : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 构造带 BOM 的 UTF-8 CSV（Excel 直接打开中文不乱码）。 */
export function buildUsageCsv(
  rows: ReadonlyArray<Omit<UsageRecord, "id"> & { id?: number }>,
): string {
  const header = [
    "时间(ISO)",
    "类型",
    "模型",
    "输入tokens",
    "输出tokens",
    "合计tokens",
    "书籍ID",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        new Date(r.ts).toISOString(),
        KIND_LABEL[r.kind] ?? r.kind,
        r.model,
        r.prompt,
        r.completion,
        r.total,
        r.bookId ?? "",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return `\uFEFF${lines.join("\r\n")}`;
}
