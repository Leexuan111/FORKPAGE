import type { Book } from "./types";
import { tianmingPlan } from "./tianmingPlan";
import {
  tianmingTree,
  tianmingEntry,
  TIANMING_TREE_VERSION,
} from "./tianming";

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
    // 完整预制分支树：系统选项、死亡分支、跨篇继承全部即时可达，不调用模型。
    nodes: tianmingTree,
    current: tianmingEntry,
    prepared: TIANMING_CHAPTERS,
    treeVersion: TIANMING_TREE_VERSION,
  },
];
