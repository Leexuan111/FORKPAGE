/**
 * 三本离线体验书的剧本图校验：
 * - 节点 id 唯一、start 存在、arc 下标合法
 * - play 节点必须有 2–4 个选项，每个 next 指向存在的节点；delta 维度与 rules 对齐
 * - dead 节点无选项；clear 节点可选 nextArc 指向下一篇入口节点
 * - 从 start 出发沿选项与 nextArc 必须全部可达
 * 用法：node_modules/.bin/esbuild scripts/check-demos.ts --bundle --platform=node --outfile=node_modules/.cache/check-demos.mjs && node node_modules/.cache/check-demos.mjs
 */
import { demo0 } from "../src/demo/demo0";
import { demo1 } from "../src/demo/demo1";
import { demo2 } from "../src/demo/demo2";
import type { Demo } from "../src/demo/types";

const demos: Demo[] = [demo0, demo1, demo2];
let errors = 0;
const fail = (msg: string) => {
  errors++;
  console.error("  ✗ " + msg);
};

for (const d of demos) {
  console.log(`\n《${d.title}》 ${d.id}`);
  const ids = new Set<string>();
  for (const id of Object.keys(d.nodes)) {
    if (ids.has(id)) fail("节点 id 重复：" + id);
    ids.add(id);
  }
  if (!ids.has(d.start)) fail("start 节点不存在：" + d.start);

  for (const a of d.arcs) {
    if (!a.title.trim() || !a.summary.trim() || a.chapter.trim().length < 100)
      fail(`篇章「${a.title}」信息不完整或正文过短（≥100 字）`);
  }

  for (const [id, n] of Object.entries(d.nodes)) {
    const ctx = `节点 ${id}`;
    if (!Number.isInteger(n.arc) || n.arc < 0 || n.arc >= d.arcs.length)
      fail(`${ctx} arc=${n.arc} 超出篇章范围 0..${d.arcs.length - 1}`);
    if (!n.scene || n.scene.trim().length < 40)
      fail(`${ctx} 场景文本过短（<40 字）`);

    if (n.result === "dead") {
      if (n.choices?.length) fail(`${ctx} 死亡节点不应有选项`);
    } else if (n.result === "clear") {
      if (n.choices?.length) fail(`${ctx} clear 节点不应有选项`);
      if (n.nextArc !== undefined && !ids.has(n.nextArc))
        fail(`${ctx} nextArc 指向不存在的节点：${n.nextArc}`);
    } else {
      const c = n.choices?.length ?? 0;
      if (c < 2 || c > 4) fail(`${ctx} play 节点选项数应为 2–4，实际 ${c}`);
      for (const ch of n.choices ?? []) {
        if (!ch.label.trim()) fail(`${ctx} 存在空选项文案`);
        if (!ids.has(ch.next))
          fail(`${ctx} 选项「${ch.label}」next 不存在：${ch.next}`);
        if (ch.delta && ch.delta.length !== d.rules.length)
          fail(
            `${ctx} 选项「${ch.label}」delta 维度 ${ch.delta.length} 与属性 ${d.rules.length} 不一致`,
          );
      }
    }
  }

  // 可达性：选项边 + clear 的 nextArc 边
  const seen = new Set<string>();
  const queue = [d.start];
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    const n = d.nodes[id];
    if (!n) continue;
    for (const ch of n.choices ?? []) if (!seen.has(ch.next)) queue.push(ch.next);
    if (n.nextArc && !seen.has(n.nextArc)) queue.push(n.nextArc);
  }
  for (const id of ids)
    if (!seen.has(id)) fail(`节点 ${id} 从 start 不可达`);

  const dead = Object.values(d.nodes).filter((n) => n.result === "dead").length;
  const clear = Object.values(d.nodes).filter((n) => n.result === "clear").length;
  const plays = Object.values(d.nodes).filter((n) => !n.result).length;
  const chapters = d.arcs.reduce((s, a) => s + a.chapter.length, 0);
  console.log(
    `  ✓ ${d.arcs.length} 篇 / ${ids.size} 节点（抉择 ${plays} · 死亡 ${dead} · 结局/过场 ${clear}）/ 原文 ${chapters} 字 / 可达 ${seen.size}`,
  );
}

if (errors) {
  console.error(`\n✗ 体验书校验失败：${errors} 个问题`);
  process.exit(1);
}
console.log("\n✓ 三本体验书全部通过校验");
