import type { Book, Step, Turn } from "./types";

const scripts = [
  [
    "零点回程",
    "悬疑",
    "沈砚",
    "末班站台",
    "逆行时刻",
    "午夜，废弃七年的地铁站亮起了灯。车门打开，儿时的你正在车厢里冲你挥手。站务室的电话也在这时响起。",
    "接起站务室的电话",
    "直接登上列车",
    "电话里是自己的声音：“别让他把票交给检票员。”听筒下压着一张返程票。你抓起它，赶在关门前挤进了车厢。",
    "门在身后合上。男孩把半张车票塞给你。检票员的剪票钳已经贴上了你的手腕。",
    "两张票拼出一张旧日历。车窗外，你失踪那天的雨正倒着落回天空。",
    "你交出了半张票，手腕上浮出鲜红的日期。窗外闪过你童年的家。",
    "男孩指着尽头那扇门：“只有一个人能回去。”",
    "让男孩先走",
    "推开门，自己回去",
    "男孩跌进雨里。多年后，他成了站务员，每到午夜就会拨通一个熟悉的号码。",
    "你回到了站台，口袋里传来咔嚓一声。那张童年的照片上，只剩下一把无人撑着的伞。",
  ],
  [
    "灯塔以北",
    "科幻",
    "林遥",
    "孤岛来信",
    "第二道光",
    "海水淹没最后一条街时，塔顶收到了来自北方的求救信号。北方没有岛屿，只有一座沉没的城市。",
    "破译信号来源",
    "驾驶小艇出发",
    "电波里藏着一张水下航图。你带着它潜入城中，认出母亲工作的旧实验室。",
    "暗流掀翻小艇。你游进一扇亮着微光的舷窗，发现了母亲的工作证。",
    "航图标出一条供氧通道，你沿它找到了潜城的心脏。",
    "你借工作证打开气密门，耗尽最后一口氧气才浮出水面。",
    "整座城在玻璃下呼吸。中控屏问：是否向地表公布避难所坐标？",
    "广播坐标",
    "关闭信标",
    "清晨，渔船连成星河。你第一次看到北边也有灯塔亮起。",
    "潮水退去时，地表人再也没听过那段电波。你留了下来，成为新一任守灯人。",
  ],
  [
    "山鬼借春",
    "志怪",
    "阿芜",
    "雪夜叩门",
    "人间四月",
    "大雪封山三年。今夜，门外站着一位披鹿皮的姑娘，怀里捧着一枝新桃。她说想借你的春天。",
    "请她进屋烤火",
    "循着她的脚印进山",
    "她在火边化作一只白鹿，留下一粒发烫的种子。你带着种子追进山林。",
    "雪下的脚印竟通往山神旧祠。你赤手扒开冰层，找到一枚铜铃。",
    "种子破壳，桃根一路伸向旧祠，唤醒了沉睡的山灵。",
    "你摇响铜铃，冻僵的指尖渗出血珠。山灵终于睁开眼睛。",
    "山灵指向两扇门。一扇通向故乡，一扇通向四季的源头。",
    "将春天带回村庄",
    "接替山灵守护四季",
    "一夜风暖，漫山桃花。村人说每年花开，总有白鹿来衔你的衣角。",
    "你成了山中的第一缕暖风。每逢惊蛰，你都能听见家人推开窗的声音。",
  ],
];
export const demos: Book[] = scripts.map(
  ([title, genre, role, a, b, intro, , , x, , y, , z, , , last], i) => ({
    id: `demo${i}`,
    title,
    roles: [role],
    source: "体验",
    updated: 0,
    nodes: [],
    chapters: [
      { title: a, text: [intro, x, y].join("\n\n") },
      { title: b, text: z + "\n\n" + last },
    ],
    arcs: [
      { start: 0, title: a, summary: genre },
      { start: 1, title: b, summary: "" },
    ],
    rules: [
      { name: "精力", max: 100, initial: 100, description: "冒险行动消耗精力" },
      { name: "线索", max: 3, initial: 0, description: "探索得到的线索" },
    ],
  }),
);
export function demoTurn(
  book: Book,
  p: Step | undefined,
  action: string,
): Turn {
  const s = scripts[demos.findIndex((d) => d.title === book.title)];
  const make = (
    scene: string,
    options: string[],
    stats: number[],
    memory: string,
    end: Turn["end"] = "play",
  ) => ({ scene, options, stats, memory, end });
  if (!p) return make(s[5], s.slice(6, 8), [100, 0], "开场");
  const first = action === p.options[0];
  if (p.arc === 1)
    return make(s[first ? 15 : 16], [], p.stats, p.memory, "clear");
  if (p.end === "clear")
    return make(
      (p.stats[1] === 2
        ? "先前的发现让你看清了真相。"
        : "你还没能拼出完整的真相。") +
        "\n\n" +
        s[12],
      s.slice(13, 15),
      p.stats,
      p.memory,
    );
  if (!p.parent)
    return make(
      s[first ? 8 : 9],
      ["顺着线索往前走", "不顾警告，闯入禁区（致命危险）"],
      first ? [90, 2] : [65, 1],
      action,
    );
  if (!first)
    return make(
      "你越过了最后一道警戒线。周围的声音突然消失，黑暗漫过头顶。",
      [],
      [0, p.stats[1]],
      p.memory,
      "dead",
    );
  return make(
    s[p.stats[1] === 2 ? 10 : 11],
    [],
    [p.stats[0] - 10, p.stats[1]],
    p.memory,
    "clear",
  );
}
