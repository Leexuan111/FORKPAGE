/**
 * 《请活到天明时分》的轻量常量：不依赖 arc0–arc6 节点数据，
 * 供 src/builtin.ts 书架元信息与首帧逻辑使用；完整分支树在需要时
 * 经 src/builtinFull.ts → src/tianming/index.ts 动态加载。
 */

/** 预制分支树版本：结构修订时 +1，旧存档启动时按 id 合并最新烘焙节点并重置入口 */
export const TIANMING_TREE_VERSION = 2;

/** 烘焙树入口（沿用 tianmingPlan.seed 的 id，保证旧存档可被覆盖升级） */
export const tianmingEntry = "tianming-seed-v1";

/** 章节数与 public/novel-tianming.txt 的解析结果一致；正文仍在打开时从本地文件读取。 */
export const TIANMING_CHAPTERS = 338;
