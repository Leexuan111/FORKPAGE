import type { Book } from "../types";

/**
 * 三本体验书的「轻量目录」：只保留书架卡片、备份校验与删除墓碑判断所需的元信息，
 * 不含长篇章节正文（arcs[].chapter）与可游玩节点图（nodes）。
 * 完整剧本在打开书本 / 游玩抉择时才动态 import("./index") 加载，减小首屏主包体积。
 *
 * 注意：这里的 id、标题、篇章数量与 summary 必须与 demo0/1/2 保持一致，
 * scripts/check-demos.ts 会校验一致性。
 */
const catalogEntries: Pick<Book, "id" | "title" | "arcs">[] = [
  {
    id: "demo0",
    title: "零点回程",
    arcs: [
      { title: "末班站台", start: 0, summary: "停运七年的青石站忽然亮灯，失踪的男孩重新出现在站台上。" },
      { title: "逆行时刻", start: 1, summary: "列车开始倒着行驶，车窗外的日期一天天退回从前。" },
      { title: "票根背面", start: 2, summary: "列车驶入时刻表之外的白日旧城，沈砚在三条站规与旧人之间追查检票员的来历。" },
      { title: "检票员的班次", start: 3, summary: "驾驶室后的母钟封存历代值班员，男孩的身世与循环的规则同时逼近真相。" },
      { title: "无人终点", start: 4, summary: "列车停在零点之前，站台上只有一个还能回去的位置。" },
    ],
  },
  {
    id: "demo1",
    title: "灯塔以北",
    arcs: [
      { title: "孤岛来信", start: 0, summary: "海水淹没最后一条街，北方传来一段十二年前的呼救。" },
      { title: "沉没之城", start: 1, summary: "静水区下方，一座城市的窗一扇一扇亮起。" },
      { title: "十二年前的航次", start: 2, summary: "磁带、录像与名册，还原封城那一夜的真相。" },
      { title: "维生舱里的人", start: 3, summary: "绿光连成河，母亲把一座城的两难交到他手中。" },
      { title: "第二道光", start: 4, summary: "闸门后是一条通往海面的竖井，城里还有一年的空气。" },
    ],
  },
  {
    id: "demo2",
    title: "山鬼借春",
    arcs: [
      { title: "雪夜叩门", start: 0, summary: "大雪封山三年，披鹿皮的姑娘来借一炉火。" },
      { title: "山神旧祠", start: 1, summary: "铜钟下压着一整个季节的风声。" },
      { title: "钟内四季", start: 2, summary: "倒扣铜钟里，锁着春桃、夏雨与秋刀。" },
      { title: "白鹿旧约", start: 3, summary: "四十年前的旧约，把母亲、白鹿与阿芜系在一处。" },
      { title: "人间四月", start: 4, summary: "一粒种子，决定山与村谁能等到春天。" },
    ],
  },
];

export const DEMO_IDS: string[] = catalogEntries.map((e) => e.id);

export const DEMO_TITLES: Set<string> = new Set(
  catalogEntries.map((e) => e.title),
);

/** 书架使用的体验书桩对象：打开时由 main.open() 替换为 ./index 的完整 Book。 */
export const demoCatalog: Book[] = catalogEntries.map((e) => ({
  id: e.id,
  title: e.title,
  source: "体验",
  updated: 0,
  chapters: [],
  arcs: e.arcs,
  roles: [],
  rules: [],
  nodes: [],
  prepared: e.arcs.length,
}));
