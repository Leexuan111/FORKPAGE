import type { Book } from "./types";
import { tianmingPlan } from "./tianmingPlan";

// 章节数与 public/novel-tianming.txt 的解析结果一致；正文仍在打开时从本地文件读取。
const TIANMING_CHAPTERS = 338;

export const builtinBooks: Book[] = [
  {
    id: "tianming",
    title: "请活到天明时分",
    source: "导入",
    builtin: "/novel-tianming.txt",
    updated: 0,
    chapters: [],
    arcs: tianmingPlan.arcs,
    roles: tianmingPlan.roles,
    rules: tianmingPlan.rules,
    nodes: [tianmingPlan.seed],
    current: tianmingPlan.seed.id,
    prepared: TIANMING_CHAPTERS,
  },
];
