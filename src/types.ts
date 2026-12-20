export type Config = {
  format: "Chat" | "Responses" | "Anthropic";
  url: string;
  full: boolean;
  model: string;
  key: string;
  /** 经济模式：减少检索章节数、上下文与输出上限 */
  economy?: boolean;
  /** 结构化解析/创作专用的便宜模型；留空则统一使用 model */
  cheapModel?: string;
  /** 本机每日 token 软上限（按自然日，0/空为不限）；达到后阻止新请求 */
  dailyTokenLimit?: number;
  /** 流式输出开关，缺省视为开启；服务商不返回 SSE 时自动回退普通 JSON */
  stream?: boolean;
};
export type Chapter = { title: string; text: string };
export type Arc = { title: string; start: number; summary: string }; // start 为从零开始的章节索引
export type Rule = {
  name: string;
  max: number;
  initial: number;
  description: string;
};
export type Plan = { arcs: Arc[]; roles: string[]; rules: Rule[] };
export type Turn = {
  scene: string;
  options: string[];
  stats: number[];
  memory: string;
  end: "play" | "dead" | "clear";
  arc?: number;
  point?: string;
};
export type Step = Turn & {
  id: string;
  parent?: string;
  action: string;
  role: string;
  arc: number;
  /** 与 options 按下标对齐：预制选项对应的内置节点 id；缺失时该选项走 AI 生成 */
  next?: (string | null)[];
  /** 自由输入行动文本 -> 已生成节点 id 的持久缓存，回退重述同一行动时零请求直达 */
  actionNext?: Record<string, string>;
  /** 时间线分组："canon" 为构建期预制主线；其他值为自定义行动开出的独立支线 id */
  lane?: string;
  /** 是否为书本构建时预制的节点（即时可达，不调用模型） */
  baked?: boolean;
};
export type Book = Plan & {
  id: string;
  title: string;
  chapters: Chapter[];
  nodes: Step[];
  current?: string;
  updated: number;
  source: "导入" | "原创" | "体验";
  prepared?: number; // 已分析完成的章节数
  builtin?: string; // 内置小说文件的地址
  treeVersion?: number; // 内置预制分支树版本，升级时合并新节点并重置入口
  cover?: number; // 书架封面序号（0~9），新建书本时按顺序循环分配
};
export type Run = (job: (signal: AbortSignal) => Promise<void>) => void;
export type Save = (book: Book) => Promise<Book>;
