import type { Book } from "./types";

/** 书架封面库总数：与 BookCover.tsx 中的图案一一对应（序号 0 ~ COVER_COUNT-1）。 */
export const COVER_COUNT = 10;

/** 新建书本封面顺序游标的本地存储键（带版本，未来调整分配规则时可平滑迁移）。 */
const COVER_SEQ_KEY = "fork-cover-seq-v1";

/**
 * 四本内置/体验书固定使用前四款定制封面。
 * 即使本机存档是在封面字段上线前生成的（缺少 cover），书架与水合前后也不会跳图。
 */
const FIXED_COVER: Record<string, number> = {
  demo0: 0,
  demo1: 1,
  demo2: 2,
  tianming: 3,
};

/**
 * 新增书本时「按顺序」取封面：0 → 9 循环；游标单调递增，删除书本不回收序号。
 * 前 4 个序号预留给内置/体验书，因此第一本用户新书从第 5 款（序号 4）开始。
 */
export function nextCoverIndex(): number {
  let next = 4;
  try {
    const stored = localStorage.getItem(COVER_SEQ_KEY);
    if (stored !== null) {
      const raw = Number(stored);
      if (Number.isInteger(raw) && raw >= 0) next = raw;
    }
    localStorage.setItem(COVER_SEQ_KEY, String(next + 1));
  } catch {
    // 隐私模式 / 存储被禁用：退化为时间戳取模，仍保证拿到合法序号。
    next = Date.now() % COVER_COUNT;
  }
  return ((next % COVER_COUNT) + COVER_COUNT) % COVER_COUNT;
}

function hashTitle(title: string): number {
  return [...title].reduce((n, c) => n + c.charCodeAt(0), 0);
}

/**
 * 解析一本书当前应展示的封面序号，优先级：
 * 1. 内置/体验书的固定编号（跨版本稳定）；
 * 2. 建书时持久化的 cover 字段；
 * 3. 书架中的位置（让封面字段上线前的旧书也能按顺序铺开）；
 * 4. 标题哈希（脱离书架单独渲染时的最后兜底）。
 */
export function resolveCoverIndex(
  b: Pick<Book, "id" | "title" | "cover">,
  shelfIndex?: number,
): number {
  const fixed = FIXED_COVER[b.id];
  if (fixed !== undefined) return fixed % COVER_COUNT;
  if (typeof b.cover === "number" && Number.isInteger(b.cover)) {
    return ((b.cover % COVER_COUNT) + COVER_COUNT) % COVER_COUNT;
  }
  if (
    typeof shelfIndex === "number" &&
    Number.isInteger(shelfIndex) &&
    shelfIndex >= 0
  ) {
    return shelfIndex % COVER_COUNT;
  }
  return hashTitle(b.title) % COVER_COUNT;
}
