export type Config = {
  format: "Chat" | "Responses" | "Anthropic";
  url: string;
  full: boolean;
  model: string;
  key: string;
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
};
export type Step = Turn & {
  id: string;
  parent?: string;
  action: string;
  role: string;
  arc: number;
};
export type Book = Plan & {
  id: string;
  title: string;
  chapters: Chapter[];
  nodes: Step[];
  current?: string;
  updated: number;
  source: "导入" | "原创" | "体验";
};
export type Run = (job: (signal: AbortSignal) => Promise<void>) => void;
export type Save = (book: Book) => Promise<void>;
