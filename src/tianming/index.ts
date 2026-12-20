import type { Step } from "../types";
import { arc0Nodes } from "./arc0";
import { arc1Nodes } from "./arc1";
import { arc2Nodes } from "./arc2";
import { arc3Nodes } from "./arc3";
import { arc4Nodes } from "./arc4";
import { arc5Nodes } from "./arc5";
import { arc6Nodes } from "./arc6";

// 轻量常量下沉到 ./meta，使书架元信息不必拉入 arc0–arc6 节点数据。
export { TIANMING_TREE_VERSION, tianmingEntry } from "./meta";

export const TIANMING_ARC_COUNT = 7;

/** 七篇预制主线节点，按 arc 顺序拼接；跨篇 next 指向下一篇 root */
export const tianmingTree: Step[] = [
  ...arc0Nodes,
  ...arc1Nodes,
  ...arc2Nodes,
  ...arc3Nodes,
  ...arc4Nodes,
  ...arc5Nodes,
  ...arc6Nodes,
];
