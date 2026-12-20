import type { Rule } from "../types";

export type Choice = { label: string; next: string; delta?: number[] };
export type DemoNode = {
  arc: number;
  scene: string;
  choices?: Choice[];
  result?: "dead" | "clear";
  nextArc?: string;
};
export type Demo = {
  id: string;
  title: string;
  genre: string;
  role: string;
  roles: string[];
  rules: Rule[];
  arcs: { title: string; summary: string; chapter: string }[];
  start: string;
  nodes: Record<string, DemoNode>;
};
