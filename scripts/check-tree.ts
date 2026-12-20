/**
 * 预制分支树静态校验：id 唯一、跳转目标存在、选项/next 对齐、
 * 数值合法、每篇 root/clear 与跨篇钩子完整、无不可达节点。
 * 运行：npm run check:tree（经 esbuild 打包后在 node 执行）
 */
import { tianmingTree, tianmingEntry, TIANMING_ARC_COUNT } from "../src/tianming";
import { RULE_MAX } from "../src/tianming/canon";

const errors: string[] = [];
const warns: string[] = [];
const fail = (msg: string) => errors.push(msg);
const warn = (msg: string) => warns.push(msg);

const ids = new Map<string, number>();
tianmingTree.forEach((n, i) => {
  if (ids.has(n.id)) fail(`重复节点 id：${n.id}`);
  ids.set(n.id, i);
});

if (!ids.has(tianmingEntry)) fail(`入口节点不存在：${tianmingEntry}`);

for (const n of tianmingTree) {
  const tag = `[${n.id}]`;
  // play 节点的 next 与 options 按下标对齐；dead/clear 没有选项，
  // clear 的 next 至多保留 1 个跨篇入口供“继承结局”按钮使用。
  if (n.end === "play" && n.options.length !== n.next.length) {
    fail(`${tag} play 节点 options(${n.options.length}) 与 next(${n.next.length}) 长度不一致`);
  }
  if (n.end === "play" && (n.options.length < 2 || n.options.length > 4)) {
    fail(`${tag} play 节点选项数应在 2–4 个，实际 ${n.options.length}`);
  }
  if (!n.scene || n.scene.trim().length < 60) fail(`${tag} 场景文本过短（<60 字）`);
  if (n.stats.length !== 5) fail(`${tag} stats 长度必须为 5，实际 ${n.stats.length}`);
  n.stats.forEach((v, k) => {
    if (!Number.isFinite(v)) fail(`${tag} stats[${k}] 非数字`);
    if (v < 0) fail(`${tag} stats[${k}] = ${v} 为负`);
    if (v > RULE_MAX[k]) fail(`${tag} stats[${k}] = ${v} 超过上限 ${RULE_MAX[k]}`);
  });
  for (const target of n.next) {
    if (!ids.has(target)) fail(`${tag} next 指向不存在的节点：${target}`);
  }
  if (n.end === "dead") {
    if (n.options.length !== 0 || n.next.length !== 0) fail(`${tag} dead 节点不应有选项`);
    if (n.stats[0] !== 0) fail(`${tag} dead 节点生命必须为 0`);
  }
  if (n.end === "clear" && n.options.length !== 0) fail(`${tag} clear 节点不应有选项`);
  if (n.arc < 0 || n.arc >= TIANMING_ARC_COUNT) fail(`${tag} arc=${n.arc} 越界`);
  if (n.lane !== "canon" || n.baked !== true) fail(`${tag} 缺少 canon/baked 标记`);
}

// 每篇 root / clear
for (let a = 0; a < TIANMING_ARC_COUNT; a++) {
  const rootId = a === 0 ? tianmingEntry : `tm-a${a}-root`;
  const clearId = `tm-a${a}-clear`;
  if (!ids.has(rootId)) fail(`第 ${a + 1} 篇缺少 root：${rootId}`);
  if (!ids.has(clearId)) fail(`第 ${a + 1} 篇缺少 clear：${clearId}`);
  const clear = tianmingTree.find((n) => n.id === clearId);
  if (clear) {
    if (clear.end !== "clear") fail(`${clearId} end 应为 clear`);
    if (a < TIANMING_ARC_COUNT - 1) {
      if (clear.next[0] !== `tm-a${a + 1}-root`) {
        fail(`${clearId} 必须跨篇指向 tm-a${a + 1}-root，实际 ${clear.next[0] ?? "（空）"}`);
      }
    } else if (clear.next.length !== 0) {
      fail(`${clearId} 终篇不应有后继`);
    }
  }
  // 每篇至少两个死亡结局
  const deadCount = tianmingTree.filter((n) => n.arc === a && n.end === "dead").length;
  if (deadCount < 2) warn(`第 ${a + 1} 篇死亡分支少于 2 个（当前 ${deadCount}）`);
  // 每篇节点数
  const count = tianmingTree.filter((n) => n.arc === a).length;
  if (count < 12) warn(`第 ${a + 1} 篇节点数偏少：${count}`);
  console.log(`arc${a}: ${count} 节点，死亡 ${deadCount}，root=${rootId}`);
}

// 可达性（从入口沿 next）
const seen = new Set<string>();
const queue = [tianmingEntry];
while (queue.length) {
  const id = queue.shift()!;
  if (seen.has(id)) continue;
  seen.add(id);
  const n = tianmingTree[ids.get(id)!];
  for (const t of n.next) if (!seen.has(t)) queue.push(t);
}
for (const n of tianmingTree) {
  if (!seen.has(n.id)) fail(`节点不可达：${n.id}`);
}

if (warns.length) {
  console.warn(`\n⚠ ${warns.length} 条警告：`);
  warns.forEach((w) => console.warn("  " + w));
}
if (errors.length) {
  console.error(`\n✗ ${errors.length} 个错误：`);
  errors.forEach((e) => console.error("  " + e));
  process.exit(1);
}
console.log(`\n✓ 分支树校验通过：${tianmingTree.length} 个节点，全部可达，跳转与数值合法。`);
