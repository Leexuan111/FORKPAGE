import type { Book } from "./types";
import { tianmingPlan } from "./tianmingPlan";
import {
  TIANMING_CHAPTERS,
  TIANMING_TREE_VERSION,
  tianmingEntry,
} from "./tianming/meta";

/** 内置书 id 集合：删除墓碑判断等同步场景使用，避免拉入分支树。 */
export const BUILTIN_IDS = ["tianming"];

/**
 * 内置书的书架元信息（轻量，不含 148 个烘焙节点）。
 * 完整可游玩书本由 ./builtinFull 的 loadBuiltinBook() 动态加载。
 */
export const builtinMetas: Book[] = [
  {
    id: "tianming",
    title: "请活到天明时分",
    source: "导入",
    cover: 3,
    builtin: "/novel-tianming.txt",
    updated: 0,
    chapters: [],
    arcs: tianmingPlan.arcs,
    roles: tianmingPlan.roles,
    rules: tianmingPlan.rules,
    nodes: [],
    current: tianmingEntry,
    prepared: TIANMING_CHAPTERS,
    treeVersion: TIANMING_TREE_VERSION,
  },
];
