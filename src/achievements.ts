import type { Book } from "./types";
import type { EndingRecord } from "./endings";

// 成就徽章与阅读报告：纯函数派生模块。
// 这里不读 localStorage / IndexedDB、不发请求、不依赖 React；
// 所有原始数据由 Achievements.tsx 采集后通过 deriveAchievements 注入。

export const BADGE_TOTAL = 9;

export type BadgeId =
  | "first-step"
  | "first-ending"
  | "first-death"
  | "first-clear"
  | "explorer"
  | "collector"
  | "bibliophile"
  | "theater"
  | "all-endings";

export type Badge = {
  id: BadgeId;
  name: string;
  /** 解锁条件文案 */
  desc: string;
  /** 报告卡印章中单字（Canvas 无法直接使用 lucide 组件，用汉字印章替代） */
  seal: string;
  unlocked: boolean;
  /** 与结局记录相关的成就：最近一条相关记录的时间戳 */
  at?: number;
};

export type AchievementInput = {
  /** Dexie books 表中的全部持久化书（真实写入过本机的存档） */
  storedBooks: Book[];
  /** 书架当前展示的书数（Home 传入的 visibleShelf，含未游玩的内置/体验默认书桩） */
  shelfCount: number;
  /** localStorage fork-endings-v1 中全部书的结局记录 */
  records: EndingRecord[];
  /** localStorage fork-theater-used === "1" */
  theaterUsed: boolean;
  /** 可统计的结局/过场节点总数（三本体验剧本 + 《请活到天明时分》预制树） */
  endingTotal: number;
};

export type AchievementStats = {
  bookCount: number;
  visitedNodes: number;
  endingCount: number;
  deadCount: number;
  clearCount: number;
  unlockedCount: number;
  badgeTotal: number;
  endingTotal: number;
};

/**
 * 累计访问节点口径（重要）：
 * Book / Step 数据结构中没有 history / visited 之类的访问数组（见 src/types.ts），
 * 因此以 Dexie 各书存档内的 nodes 节点记录作为「历史长度」代理，并跨书按节点 id
 * 去重计数（AI 生成节点 id 为 crypto.randomUUID()，烘焙/预制节点使用全局唯一字符串
 * id，跨书不会碰撞）。
 * 偏差说明：《请活到天明时分》这类内置烘焙书在首次保存（打开正文/首次选择）时会把
 * 整棵预制分支树（148 个节点，见 scripts/metrics.ts 输出）整体写入 Dexie，其中包含
 * 尚未走到的预制节点，所以该口径对烘焙书偏宽；三本体验书的 Book.nodes 只保存玩家
 * 实际走过的运行时节点（见 src/main.tsx open() 注释），计数是准确的。
 */
export function countVisitedNodes(books: Book[]): number {
  const ids = new Set<string>();
  for (const b of books) {
    for (const n of b.nodes) ids.add(n.id);
  }
  return ids.size;
}

function latestAt(list: EndingRecord[]): number | undefined {
  return list.reduce<number | undefined>(
    (max, r) => (max === undefined || r.at > max ? r.at : max),
    undefined,
  );
}

export type AchievementDerivation = {
  stats: AchievementStats;
  badges: Badge[];
};

/** 由本机数据派生 6 项统计与 9 枚徽章的解锁状态（不修改任何入参/业务数据）。 */
export function deriveAchievements(
  input: AchievementInput,
): AchievementDerivation {
  const { storedBooks, shelfCount, records, theaterUsed, endingTotal } = input;

  const deadRecords = records.filter((r) => r.kind === "dead");
  const clearRecords = records.filter((r) => r.kind === "clear");
  const visitedNodes = countVisitedNodes(storedBooks);
  // 任意一本持久化书存在 current 指针或已落库节点，即视为已有游玩/开书进度。
  const hasAnyProgress = storedBooks.some(
    (b) => Boolean(b.current) || b.nodes.length > 0,
  );

  const badges: Badge[] = [
    {
      id: "first-step",
      name: "初入岔路",
      desc: "任意书存在游玩进度",
      seal: "步",
      unlocked: hasAnyProgress,
    },
    {
      id: "first-ending",
      name: "结局初现",
      desc: "收集第 1 个结局",
      seal: "结",
      unlocked: records.length >= 1,
      at: latestAt(records),
    },
    {
      id: "first-death",
      name: "首次陨落",
      desc: "抵达 1 个陨落结局",
      seal: "陨",
      unlocked: deadRecords.length >= 1,
      at: latestAt(deadRecords),
    },
    {
      id: "first-clear",
      name: "迎来天明",
      desc: "抵达 1 个通关结局",
      seal: "明",
      unlocked: clearRecords.length >= 1,
      at: latestAt(clearRecords),
    },
    {
      id: "explorer",
      name: "分支旅人",
      desc: "累计访问节点达到 50",
      seal: "索",
      unlocked: visitedNodes >= 50,
    },
    {
      id: "collector",
      name: "结局收藏家",
      desc: "收集结局达到 10",
      seal: "藏",
      unlocked: records.length >= 10,
      at: latestAt(records),
    },
    {
      id: "bibliophile",
      name: "四库全书",
      desc: "书架藏书达到 4 本",
      seal: "书",
      unlocked: shelfCount >= 4,
    },
    {
      id: "theater",
      name: "剧场观众",
      desc: "使用过一次自动剧场",
      seal: "剧",
      unlocked: theaterUsed,
    },
    {
      id: "all-endings",
      name: "命运全览",
      desc:
        endingTotal > 0
          ? `收集全部 ${endingTotal} 个可统计结局`
          : "收集全部可统计结局",
      seal: "全",
      // 分母为 0（内置统计模块不可用）时保持锁定，禁止编造数字。
      unlocked: endingTotal > 0 && records.length >= endingTotal,
      at: latestAt(records),
    },
  ];

  return {
    stats: {
      bookCount: shelfCount,
      visitedNodes,
      endingCount: records.length,
      deadCount: deadRecords.length,
      clearCount: clearRecords.length,
      unlockedCount: badges.filter((b) => b.unlocked).length,
      badgeTotal: BADGE_TOTAL,
      endingTotal,
    },
    badges,
  };
}
