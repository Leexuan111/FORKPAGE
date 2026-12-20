import type { Step } from "../types";

/** 构建期预制主线的时间线 id；自定义行动生成的支线使用各自节点 id 作为 lane */
export const CANON_LANE = "canon";

/** 五维属性上限，顺序与 tianmingPlan.rules 对齐：生命/体力/理智/污染/生存积分 */
export const RULE_MAX = [100, 100, 100, 100, 100] as const;

export type CanonInput = Omit<Step, "role" | "arc" | "lane" | "baked"> &
  Partial<Pick<Step, "role">>;

/** 统一补全预制节点的公共字段，保证七篇树的结构一致 */
export function canonNode(arc: number, s: CanonInput): Step {
  return {
    role: "邵澜",
    ...s,
    arc,
    lane: CANON_LANE,
    baked: true,
  };
}
