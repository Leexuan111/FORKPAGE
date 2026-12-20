import { tianmingTree } from "../src/tianming/index";
import { demo0 } from "../src/demo/demo0";
import { demo1 } from "../src/demo/demo1";
import { demo2 } from "../src/demo/demo2";
import type { Demo } from "../src/demo/types";

const len = (s: string | undefined | null) => (s ? [...s].length : 0);

function reportTianming() {
  const byArc = new Map<number, { n: number; scene: number; opt: number }>();
  let scene = 0;
  let opt = 0;
  let dead = 0;
  let clear = 0;
  for (const st of tianmingTree) {
    scene += len(st.scene);
    const o = (st.options ?? []).reduce((a, x) => a + len(x), 0);
    opt += o;
    const a = byArc.get(st.arc) ?? { n: 0, scene: 0, opt: 0 };
    a.n++;
    a.scene += len(st.scene);
    a.opt += o;
    byArc.set(st.arc, a);
    if (st.end === "dead") dead++;
    if (st.end === "clear") clear++;
  }
  console.log("== 天明 tree ==");
  console.log(
    JSON.stringify(
      { nodes: tianmingTree.length, sceneChars: scene, optionChars: opt, total: scene + opt, dead, clear, byArc: [...byArc.entries()].map(([arc, v]) => ({ arc, ...v })) },
      null,
      1,
    ),
  );
}

function reportDemo(d: Demo) {
  const ids = Object.keys(d.nodes);
  let scene = 0;
  let opt = 0;
  let dead = 0;
  let clear = 0;
  const byArc = d.arcs.map((a, arc) => ({
    arc,
    title: a.title,
    n: 0,
    scene: 0,
    opt: 0,
    chapterChars: len(a.chapter),
  }));
  for (const id of ids) {
    const n = d.nodes[id];
    scene += len(n.scene);
    const o = (n.choices ?? []).reduce((a, c) => a + len(c.label), 0);
    opt += o;
    const row = byArc[n.arc];
    if (row) {
      row.n++;
      row.scene += len(n.scene);
      row.opt += o;
    }
    if (n.result === "dead") dead++;
    if (n.result === "clear") clear++;
  }
  const chapterChars = d.arcs.reduce((a, x) => a + len(x.chapter), 0);
  console.log(`== ${d.title} (${d.id}) ==`);
  console.log(
    JSON.stringify(
      { nodes: ids.length, sceneChars: scene, optionChars: opt, playableTotal: scene + opt, chapterChars, dead, clear, byArc },
      null,
      1,
    ),
  );
}

reportTianming();
[demo0, demo1, demo2].forEach(reportDemo);
