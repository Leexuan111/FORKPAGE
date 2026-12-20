import type { Step } from "../types";
import { arc0Nodes } from "./arc0";
import { arc1Nodes } from "./arc1";
import { arc2Nodes } from "./arc2";
import { arc3Nodes } from "./arc3";
import { arc4Nodes } from "./arc4";
import { arc5Nodes } from "./arc5";
import { arc6Nodes } from "./arc6";

/** 预制分支树版本：结构修订时 +1，旧存档启动时按 id 合并最新烘焙节点并重置入口 */
export const TIANMING_TREE_VERSION = 2;

export const TIANMING_ARC_COUNT = 7;

/** 烘焙树入口（沿用 tianmingPlan.seed 的 id，保证旧存档可被覆盖升级） */
export const tianmingEntry = "tianming-seed-v1";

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
