/* 临时验收：1) 用真实 demoTurn 漫游三本体验书的每条选项边；2) 为浏览器 E2E 生成穿越新篇的路径。 */
import { writeFileSync } from "node:fs";
import { demos, demoTurn } from "../src/demo/index";
import { demo0 } from "../src/demo/demo0";
import { demo1 } from "../src/demo/demo1";
import { demo2 } from "../src/demo/demo2";
import type { Step, Turn } from "../src/types";

const graphs = [demo0, demo1, demo2];
let totalNodes = 0;

for (const book of demos) {
  const graph = graphs.find((g) => g.id === book.id)!;
  const expected = Object.keys(graph.nodes).length;
  const visited = new Set<string>();
  let calls = 0;
  const visit = (t: Turn) => {
    if (!t.point || visited.has(t.point)) return;
    visited.add(t.point);
    const step = { ...t, id: "sim-" + visited.size, role: "沈砚", action: "" } as Step;
    if (t.end === "dead") return;
    if (t.end === "clear") {
      const nt = demoTurn(book, step, "继续");
      calls++;
      if (nt.point !== t.point) visit(nt);
      return;
    }
    for (const label of t.options) {
      const nt = demoTurn(book, { ...step, action: label }, label);
      calls++;
      visit(nt);
    }
  };
  visit(demoTurn(book, undefined, ""));
  totalNodes += visited.size;
  const ok = visited.size === expected;
  console.log(
    `${book.title}: 引擎漫游 ${visited.size}/${expected} 节点，${calls} 次转换 ${ok ? "✓" : "✗"}`,
  );
  if (!ok) {
    const missing = Object.keys(graph.nodes).filter((id) => !visited.has(id));
    console.error("未覆盖：", missing);
    process.exit(1);
  }
}
console.log(`三书合计覆盖 ${totalNodes} 节点`);

// BFS 找一条 demo0 从 s0 出发、经过 arc===3 新篇、终于无 nextArc 结局的边序列
type Edge = { t: "choice"; label: string } | { t: "continue" };
function findPath(g: typeof demo0): Edge[] {
  const prev = new Map<string, { from: string; edge: Edge } | null>();
  prev.set(g.start, null);
  const q = [g.start];
  let goal: string | null = null;
  while (q.length) {
    const id = q.shift()!;
    const n = g.nodes[id];
    const edges: { to: string; edge: Edge }[] = [];
    if (n.choices)
      for (const c of n.choices) edges.push({ to: c.next, edge: { t: "choice", label: c.label } });
    if (n.result === "clear" && n.nextArc)
      edges.push({ to: n.nextArc, edge: { t: "continue" } });
    for (const e of edges) {
      if (!prev.has(e.to)) {
        prev.set(e.to, { from: id, edge: e.edge });
        q.push(e.to);
        const target = g.nodes[e.to];
        if (target.result === "clear" && !target.nextArc) {
          const pathNodes: string[] = [e.to];
          let cur: string | undefined = id;
          while (cur) {
            pathNodes.unshift(cur);
            cur = prev.get(cur!)?.from;
          }
          if (pathNodes.some((pid) => g.nodes[pid].arc === 3)) {
            goal = e.to;
            q.length = 0;
            break;
          }
        }
      }
    }
  }
  if (!goal) throw new Error("未找到穿越 arc3 的结局路径");
  const edges: Edge[] = [];
  let cur: string = goal;
  while (true) {
    const p = prev.get(cur);
    if (!p) break;
    edges.unshift(p.edge);
    cur = p.from;
  }
  return edges;
}
const path0 = findPath(demo0);
writeFileSync("node_modules/.cache/path0.json", JSON.stringify(path0, null, 1));
console.log("demo0 浏览器路径步数：", path0.length, "→", path0.map((e) => (e.t === "choice" ? "选:" + e.label.slice(0, 10) : "继续")).join(" / "));
