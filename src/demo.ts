import type { Book, Rule, Step, Turn } from "./types";

type Choice = { label: string; next: string; delta?: number[] };
type Node = {
  arc: number;
  scene: string;
  choices?: Choice[];
  result?: "dead" | "clear";
  nextArc?: string;
};
type Demo = {
  id: string;
  title: string;
  genre: string;
  role: string;
  roles: string[];
  rules: Rule[];
  arcs: { title: string; summary: string; chapter: string }[];
  start: string;
  nodes: Record<string, Node>;
};

const demosData: Demo[] = [
  {
    id: "demo0",
    title: "零点回程",
    genre: "悬疑 · 时间循环",
    role: "沈砚",
    roles: ["沈砚"],
    rules: [
      { name: "生命", max: 100, initial: 100, description: "致命伤会让生命归零，正常失败只损失精力与机会。" },
      { name: "理智", max: 100, initial: 70, description: "目睹违常之事会下降，过低时出现幻觉与误判。" },
      { name: "线索", max: 4, initial: 0, description: "收集到的票根、日历与名字，凑齐后才能看清真相。" },
    ],
    arcs: [
      {
        title: "末班站台",
        summary: "停运七年的青石站忽然亮灯，失踪的男孩重新出现在站台上。",
        chapter:
          "　　午夜零点，停运七年的青石站亮起了灯。\n　　沈砚是被广播吵醒的。「末班车即将进站，请乘客在黄线后等候。」他在这座站做值班员四年，从没听过这句播报。\n　　他推开值班室的门，站台上站着一个穿旧校服的男孩，正朝他招手。\n　　七年前的那个雨夜，就是这个男孩在他面前消失的。\n　　远处，一列没有车头灯的车缓缓驶来，车窗里坐满了低着头的人。",
      },
      {
        title: "逆行时刻",
        summary: "列车开始倒着行驶，车窗外的日期一天天退回从前。",
        chapter:
          "　　车厢里没有风，所有人都在同一秒呼吸。\n　　列车不退不进，直到沈砚把半张车票交出去。剪票钳在票面夹出一个七年前的日期，窗外的雨忽然向上飘。\n　　站名从「青石」跳成「南桥」，再跳成一片空白。\n　　男孩靠在他肩上睡着了，手里还攥着票根。驾驶室的门虚掩着，门缝里传来旧钟走针的声音。\n　　沈砚忽然明白：这列车不是往前开，是在把时间倒回去。",
      },
      {
        title: "无人终点",
        summary: "列车停在零点之前，站台上只有一个还能回去的位置。",
        chapter:
          "　　列车停在零点之前。\n　　门开了，外面是青石站，灯亮着，站台上一个还没有消失的男孩背对着沈砚。\n　　广播里传出他自己的声音：「请选择留下的人。」\n　　男孩转过身，把半张票递过来，自己退到黄线外。\n　　「只有一个人能回到七年前。」他说，「剩下的那个，要替我值夜班。」",
      },
    ],
    start: "s0",
    nodes: {
      s0: {
        arc: 0,
        scene:
          "午夜零点，停运七年的青石站忽然亮起灯。广播里一个温和的男声说：「末班车即将进站。」\n站台上，一个穿旧校服的男孩正朝你招手。你记得他——七年前那个雨夜，他就在你面前消失。玻璃倒影里，他的脚下没有影子。\n值班室的电话同时响了起来。",
        choices: [
          { label: "冲上站台，先抓住男孩的手", next: "n_grab", delta: [0, -8, 1] },
          { label: "回值班室接起电话", next: "n_phone", delta: [0, -4, 1] },
          { label: "按规章广播“本站不停车”，关掉灯", next: "n_dark", delta: [0, -6, 0] },
        ],
      },
      n_grab: {
        arc: 0,
        scene:
          "你翻过闸机，男孩却后退一步，指着轨道尽头。那里驶来一列车头灯不亮的列车，车窗里坐满了低着头的人。\n他把半张车票塞进你手心，声音很轻：「别让他们看见你的脸。」\n检票口的方向，传来金属剪票钳合拢的脆响。",
        choices: [
          { label: "把车票含在舌下，低头混进车厢", next: "n_car", delta: [0, -10, 2] },
          { label: "拉着男孩退到柱子后，等列车过去", next: "n_wait", delta: [0, -6, 1] },
          { label: "举起车票，追问这是谁的票", next: "n_ask", delta: [0, -12, 1] },
        ],
      },
      n_phone: {
        arc: 0,
        scene:
          "电话那头是变了声的你自己：「零点四十七分，别上那列车。」\n说完就断了。听筒下压着一张返程票，日期是七年前男孩失踪的那天，座位号被人用红笔圈了起来。\n窗外的男孩还站在原地，没有催你。",
        choices: [
          { label: "带上返程票，赶在关门前上车", next: "n_car", delta: [0, -6, 2] },
          { label: "把票拍下来，留在站台等四十七分", next: "n_wait", delta: [0, -4, 1] },
          { label: "砸开广播室的门，查那句播报的来源", next: "n_dark", delta: [0, -7, 1] },
        ],
      },
      n_dark: {
        arc: 0,
        scene:
          "灯灭后，站台只剩脚步声。你顺着声音摸到铁门，门上用粉笔写着你的名字，和一个已经过去的日期。\n门缝里塞着一本旧日历，停在七年前的那一页。远处，车轮摩擦铁轨的声音越来越近。",
        choices: [
          { label: "撕下那页日历，带在身上", next: "n_car", delta: [0, -5, 2] },
          { label: "退回值班室，锁门等到天亮", next: "n_wait", delta: [0, -8, 1] },
          { label: "【致命风险】沿铁轨走向黑暗深处", next: "dead_rail", delta: [0, -100, 0] },
        ],
      },
      n_car: {
        arc: 0,
        scene:
          "车厢里没有风，所有人都在同一秒呼吸。\n检票员的剪票钳从你腕边擦过，停住了。他歪过头，制服领口里没有脖子，只有一圈发黑的线缝：「票呢？」\n男孩在你身后攥紧了你的衣角。",
        choices: [
          { label: "交出半张车票，让他剪", next: "e0a", delta: [-16, -6, 3] },
          { label: "拉住男孩，一起冲过检票闸", next: "e0b", delta: [-10, -12, 2] },
          { label: "【致命风险】踹开行驶中的车门跳出去", next: "dead_jump", delta: [-100, -30, 0] },
        ],
      },
      n_wait: {
        arc: 0,
        scene:
          "列车开走后，站台安静下来。男孩不见了，地上留着一串湿脚印，一直延伸到候车室门口。\n广播又响，这次是女声：「最后一班车，只载一个人。」\n候车室的灯闪了两下，像在等你。",
        choices: [
          { label: "推门进候车室", next: "e0b", delta: [-8, -12, 2] },
          { label: "留在原地，等天亮", next: "dead_dawn", delta: [-100, -20, 0] },
        ],
      },
      n_ask: {
        arc: 0,
        scene:
          "男孩看着你手里的票，眼神忽然变得很累：「这票是我留给你的，七年前就留了。」\n检票员从车厢里走下台阶，皮鞋踩在站台边缘，一步一步。男孩把你往闸机方向推：「现在跑还来得及。」",
        choices: [
          { label: "抓住男孩一起跑", next: "e0b", delta: [-12, -10, 3] },
          { label: "把票扔给检票员，独自跑", next: "n_car", delta: [0, -14, 1] },
        ],
      },
      e0a: {
        arc: 0,
        result: "clear",
        nextArc: "a1s0",
        scene:
          "你交出了半张票，剪票钳在票面夹出一个七年前的日期。男孩松了口气。\n车窗外的雨开始向上飘，列车缓缓倒退，驶向更早的夜里。广播报站：「下一站，七年前。」\n男孩把手放在你手背上：「谢谢你没有一个人跑。」",
      },
      e0b: {
        arc: 0,
        result: "clear",
        nextArc: "a1s0",
        scene:
          "你们撞开检票闸时，整节车厢的旅客同时抬起头，脸上一片空白。\n冲进驾驶室的那一刻，所有声音都被抽走了。窗外，站名一块块倒退：南桥、旧城、七年前。\n男孩喘着气说：「我们回不去了，只能往前倒着走。」",
      },
      dead_rail: {
        arc: 0,
        result: "dead",
        scene:
          "黑暗里，铁轨比想象中更滑。你听见列车从身后追上来，却没有风。\n最后一刻，广播温柔地念出你的名字：「零号乘客，未按时回程。」",
      },
      dead_jump: {
        arc: 0,
        result: "dead",
        scene:
          "你踹开车门，跳进没有月光的夜里。身体落地的声音很轻，像一张纸。\n远处，男孩隔着车窗看着你，用手在雾上写了三个字：别回头。",
      },
      dead_dawn: {
        arc: 0,
        result: "dead",
        scene:
          "天一直没有亮。你在站台等到广播里的女声开始倒数，才发现黄线之外全是水。\n水面漫过脚踝时，你才看见男孩的湿脚印一直延伸到水里，从来没有离开过。",
      },
      a1s0: {
        arc: 1,
        scene:
          "车厢向后倒退，窗外的站名从「青石」跳成「南桥」，再跳成一片空白。\n男孩靠在你肩上睡着了，手里还攥着票根。驾驶室的门虚掩着，门缝里透出旧钟走针的声音，一下，一下。\n你腕上的日期开始发烫。",
        choices: [
          { label: "走进驾驶室，看看是谁在开车", next: "a1_cab", delta: [0, -8, 1] },
          { label: "留在座位，把两张票根拼在一起", next: "a1_ticket", delta: [0, -4, 2] },
          { label: "翻开男孩的书包", next: "a1_bag", delta: [0, -6, 1] },
        ],
      },
      a1_cab: {
        arc: 1,
        scene:
          "驾驶室里没有人，只有一台老式行车钟和一本时刻表。\n时刻表最后一页写着：零点四十七分，青石站，一名乘客没有下车。\n红色制动杆就在手边，杆上覆着一层干掉的手印。",
        choices: [
          { label: "把时刻表撕下来带走", next: "a1_end", delta: [0, -5, 2] },
          { label: "在时刻表背面写下自己的名字", next: "a1_end", delta: [0, -8, 1] },
          { label: "【致命风险】扳下红色制动杆", next: "dead_brake", delta: [0, -100, 1] },
        ],
      },
      a1_ticket: {
        arc: 1,
        scene:
          "两张半票拼在一起，背面浮出一行小字：「如果有人在零点回程，另一个人就必须留下。」\n男孩醒了，看着你，什么也没说。\n窗外的雨已经落回天上，整节车厢像浮在水里。",
        choices: [
          { label: "把票塞回男孩手里", next: "a1_end", delta: [0, -10, 2] },
          { label: "收起车票，假装没看见", next: "a1_end", delta: [0, -6, 1] },
          { label: "叫醒车厢里所有乘客", next: "a1_end", delta: [0, -12, 3] },
        ],
      },
      a1_bag: {
        arc: 1,
        scene:
          "书包里只有一本作业本，最后一页歪歪扭扭写着：「我想有人记得我。」\n字迹和你小时候一模一样。\n窗外，七年前的雨已经落到了地上，站台上的男孩正一次次朝空气挥手。",
        choices: [
          { label: "合上本子，替男孩把那句话写完", next: "a1_end", delta: [0, -6, 2] },
          { label: "把本子放回去，回到座位", next: "a1_end", delta: [0, -4, 0] },
        ],
      },
      a1_end: {
        arc: 1,
        result: "clear",
        nextArc: "a2s0",
        scene:
          "列车停在零点之前。\n门开了，外面是青石站，灯亮着，站台上一个还没有消失的男孩背对着你。\n你听见自己的声音在广播里说：「请选择留下的人。」\n男孩回过头，冲你笑了笑，像七年前一样。",
      },
      dead_brake: {
        arc: 1,
        result: "dead",
        scene:
          "你扳下制动杆。车轮发出尖锐的摩擦声，整节车厢像纸一样被折叠起来。\n窗外的日期碎成一片一片，最后只剩下一张褪色的日历，停在七年前。\n男孩的声音从很远的地方传来：「你不该停的。」",
      },
      a2s0: {
        arc: 2,
        scene:
          "站台上没有雨，也没有影子。男孩把半张票递给你，自己退到黄线外。\n「只有一个人能回到七年前。」\n远处广播开始倒计时。你腕上的日期亮得像一枚小小的灯。",
        choices: [
          { label: "让男孩先走", next: "end_boy", delta: [0, 0, 3] },
          { label: "自己先走", next: "end_self", delta: [0, 0, 1] },
          { label: "撕掉车票，拉着男孩一起留下", next: "end_together", delta: [0, -20, 3] },
          { label: "【致命风险】跳下站台，走进轨道尽头的光里", next: "dead_track", delta: [-100, -50, 0] },
        ],
      },
      end_boy: {
        arc: 2,
        result: "clear",
        scene:
          "男孩走进光里，回头冲你笑了一下。\n你留在青石站，成了新的值班员。每逢午夜，你都会拨通一个熟悉的号码，说同一句话：「别让他把票交给检票员。」\n很多年后，有个孩子接起了电话。",
      },
      end_self: {
        arc: 2,
        result: "clear",
        scene:
          "你回到七年前的那个雨夜，从水里拉起男孩的手。\n多年以后，他成了站务员；而你腕上那道鲜红的日期，再也没有褪色。\n零点回程的列车，从此少了一名乘客。",
      },
      end_together: {
        arc: 2,
        result: "clear",
        scene:
          "车票在你们手里烧起来。天亮时，青石站和男孩一起消失了。\n只有你记得，有一个夏天曾经重来过。\n后来你在旧站址开了一间小书店，门口永远挂着一盏灯。",
      },
      dead_track: {
        arc: 2,
        result: "dead",
        scene:
          "刺眼的白光把站台吞掉。\n广播里最后一句是：「零号乘客，未按时回程。」\n黑暗合拢前，你看见男孩在黄线外摇了摇头。",
      },
    },
  },
  {
    id: "demo1",
    title: "灯塔以北",
    genre: "科幻 · 沉没之城",
    role: "林遥",
    roles: ["林遥"],
    rules: [
      { name: "氧气", max: 100, initial: 100, description: "潜入水下时持续消耗，归零会失去意识。" },
      { name: "体力", max: 100, initial: 85, description: "搬运、逆流和奔跑都会消耗，过低时动作变形。" },
      { name: "真相", max: 5, initial: 0, description: "拼出的关于母亲与沉城的线索，越多越能看清全貌。" },
    ],
    arcs: [
      {
        title: "孤岛来信",
        summary: "海水淹没最后一条街，北方传来一段十二年前的呼救。",
        chapter:
          "　　海水淹没最后一条街的那年，珊瑚灯塔成了海上唯一的光。\n　　林遥守着塔顶那台老式电台，日常是记录水位，向北面呼叫，再听一整夜杂音。\n　　今夜不一样。电台自己响了，一个女声在倒数，背景里全是海水灌进船舱的声音。\n　　北方没有岛。地图上，那里只有一座十二年前沉下去的城市。\n　　而那个女声，很像他的母亲。",
      },
      {
        title: "沉没之城",
        summary: "静水区下方，一座城市的窗一扇一扇亮起。",
        chapter:
          "　　静水区的水面像一块玻璃。\n　　小艇滑进去的瞬间，所有声音都消失了。水下，一座城市的窗一扇一扇亮起来，像有人在欢迎他。\n　　林遥认得那条街。母亲的照片里，她曾站在同一块招牌下笑。\n　　氧气表停在六十。前方广场尽头，实验室的灯还亮着。",
      },
      {
        title: "第二道光",
        summary: "闸门后是一条通往海面的竖井，城里还有一年的空气。",
        chapter:
          "　　全城的灯同时熄灭，只剩实验室那一盏。\n　　母亲抬手，在起雾的玻璃上写下一个坐标，然后指向城市更深处。\n　　那里有一座还在运转的闸门，闸门后是一条通往海面的竖井。\n　　中控屏亮着：城里的空气只够再维持一年。\n　　公布坐标，还是让这座城安静地沉下去，由他决定。",
      },
    ],
    start: "s0",
    nodes: {
      s0: {
        arc: 0,
        scene:
          "海水淹没最后一条街之后，珊瑚灯塔成了海面上唯一的光。\n今夜，电台自己响了。一个女声在倒数，背景里全是海水灌进船舱的声音。她说了一个坐标，然后说：「别来。」\n北方没有岛，只有一座沉了十二年的城。那个声音很像你母亲。",
        choices: [
          { label: "回应呼救，记录坐标", next: "n_reply", delta: [0, -5, 1] },
          { label: "先检查线路，确认不是旧录音", next: "n_wire", delta: [0, -4, 1] },
          { label: "关掉电台，保存剩余电力", next: "n_off", delta: [0, -2, 0] },
        ],
      },
      n_reply: {
        arc: 0,
        scene:
          "对方回了三个字：「别来。」随后是一阵熟悉的咳嗽声。\n你母亲有慢性支气管炎，咳嗽前总会先吸一口气，这个习惯她改不掉。\n十二年前，她随科考队北上，再没有回来。电台的灯在闪，像在催你。",
        choices: [
          { label: "撬开灯塔底部的救生艇", next: "n_boat", delta: [0, -10, 2] },
          { label: "用摩斯码追问她的位置", next: "n_boat", delta: [0, -6, 2] },
          { label: "【致命风险】立刻下潜，直接游向沉城", next: "dead_dive", delta: [-100, -20, 0] },
        ],
      },
      n_wire: {
        arc: 0,
        scene:
          "线路接点上有新的盐渍，说明信号确实来自海里，不是录音。\n你翻出母亲的旧日志，最后一页画着一张航图，标着「静水区」。旁边有一行小字：鱼群会绕着城游。\n灯塔的光扫过海面，照出一串浮在水下的屋顶。",
        choices: [
          { label: "带上日志和航图出发", next: "n_boat", delta: [0, -8, 3] },
          { label: "上报总部，等待救援", next: "n_stay", delta: [0, -4, 1] },
        ],
      },
      n_off: {
        arc: 0,
        scene:
          "灯灭之后，海里反而更亮了：无数发光的鱼群聚在塔基，像一条指引方向的路。\n你想起母亲说过，鱼群会绕着沉没的城游。\n电台彻底安静下来，只有鱼尾拍水的轻响。",
        choices: [
          { label: "重新打开电台，接受坐标", next: "n_boat", delta: [0, -7, 2] },
          { label: "关灯睡觉，天亮再说", next: "n_stay", delta: [0, 10, 0] },
          { label: "潜到塔基，跟着鱼群游", next: "n_boat", delta: [0, -12, 1] },
        ],
      },
      n_boat: {
        arc: 0,
        scene:
          "救生艇的发动机只够跑一趟。你把最后的淡水装进背包。\n身后，灯塔的光扫过海面，照出一串浮在水下的屋顶。\n远处，鱼群正围着一个看不见的圆慢慢打转。",
        choices: [
          { label: "直接驶向静水区", next: "e0", delta: [0, -15, 3] },
          { label: "沿鱼群绕行，寻找更安全的入口", next: "e0", delta: [0, -8, 2] },
          { label: "掉头回灯塔，等下一次信号", next: "n_stay", delta: [0, -3, 0] },
        ],
      },
      n_stay: {
        arc: 0,
        scene:
          "你留在灯塔，信号却越来越弱，最后只剩一句断续的「别来」。\n三个月后，你在沙滩上捡到一只氧气瓶，瓶身用记号笔写着你的名字。\n那天夜里，北方的海平线上第一次出现了第二点光。",
        choices: [
          { label: "背上氧气瓶，立刻入海", next: "e0", delta: [0, -10, 2] },
          { label: "继续守灯，把光调得更亮", next: "e0", delta: [0, -4, 1] },
        ],
      },
      e0: {
        arc: 0,
        result: "clear",
        nextArc: "a1s0",
        scene:
          "静水区的水面像一块玻璃。小艇滑进去的瞬间，所有声音都消失了。\n水下，一座城市的窗一扇一扇亮起来，像有人在欢迎你。\n氧气表停在六十。前方广场尽头，实验室的灯还亮着。",
      },
      dead_dive: {
        arc: 0,
        result: "dead",
        scene:
          "你跳进海里。氧气不够支撑往返，游到第三层街道时，视野开始发黑。\n最后听见的，是电台在很远的地方喊你的名字。\n鱼群从你身边游过，没有停留。",
      },
      a1s0: {
        arc: 1,
        scene:
          "你潜入城中，氧气表停在六十。街道上悬着鱼群，商铺招牌还在缓慢摆动。\n母亲的实验室在广场尽头，门开着，里面有灯。\n旁边是值班室和一间被水泡透的潜水店，门牌都已经模糊。",
        choices: [
          { label: "直接游向实验室", next: "a1_lab", delta: [0, -10, 1] },
          { label: "先搜值班室，找备用氧气", next: "a1_oxygen", delta: [0, -6, 2] },
          { label: "进潜水店找可用的装备", next: "a1_shop", delta: [0, -8, 1] },
        ],
      },
      a1_lab: {
        arc: 1,
        scene:
          "实验室里有一台还在运转的维生舱，舱里躺着母亲。她睁着眼，胸口没有起伏。\n桌上摊着一份名单，最后一行写着你的名字，字迹很新。\n舱体的指示灯是绿色的，说明里面的人还有心跳。",
        choices: [
          { label: "打开维生舱", next: "a1_end", delta: [-15, -8, 3] },
          { label: "先读完整份名单", next: "a1_end", delta: [0, -6, 2] },
          { label: "【致命风险】砸毁维生舱，带她上浮", next: "dead_pressure", delta: [-100, -10, 1] },
        ],
      },
      a1_oxygen: {
        arc: 1,
        scene:
          "值班室里堆着旧氧气瓶。你换上一罐，表盘回到九十。\n墙上贴着撤离通知，日期是十二年前，签名人是你母亲。\n通知最后一行被水泡花了，只认得出「闸门」两个字。",
        choices: [
          { label: "带上通知，去实验室", next: "a1_end", delta: [0, -4, 3] },
          { label: "沿撤离通道直接上浮", next: "a1_end", delta: [0, -6, 1] },
          { label: "再搜一遍抽屉", next: "a1_end", delta: [0, -3, 2] },
        ],
      },
      a1_shop: {
        arc: 1,
        scene:
          "商场里漂着假人模特。你在一家潜水店找到绳索和照明棒，还捡到一张儿童画。\n画上是一座灯塔、一群鱼，和一个牵着手的大人。\n画的右下角写着：给遥遥。",
        choices: [
          { label: "拿走儿童画和照明棒", next: "a1_end", delta: [0, -6, 2] },
          { label: "只拿物资，把画留在原处", next: "a1_end", delta: [0, -4, 1] },
        ],
      },
      a1_end: {
        arc: 1,
        result: "clear",
        nextArc: "a2s0",
        scene:
          "全城的灯同时熄灭，只剩实验室那一盏。\n你贴着玻璃看见母亲抬手，在雾上写下一个坐标，然后指向城市更深处。\n那里有一座还在运转的闸门。氧气表开始报警，提醒你该做决定了。",
      },
      dead_pressure: {
        arc: 1,
        result: "dead",
        scene:
          "舱门在水压下变形。你抱住母亲上浮的一刹那，整座城的窗同时熄灭。\n压力把你的呼吸压成一小团白雾。最后一眼，是母亲睁着的眼睛。\n她一直在等的人，来了。",
      },
      a2s0: {
        arc: 2,
        scene:
          "闸门后是一条通往海面的竖井。中控屏亮着：城里的空气只够再维持一年。\n屏幕下方有两个按钮：公布坐标，或关闭信标。\n母亲的名字出现在开城名单的第一行，还没有被点亮。",
        choices: [
          { label: "公布坐标，让幸存者迁入", next: "end_open", delta: [0, -15, 3] },
          { label: "关闭信标，锁死闸门", next: "end_close", delta: [0, -10, 2] },
          { label: "留下维修闸门，自己上浮", next: "end_stay", delta: [0, -8, 3] },
        ],
      },
      end_open: {
        arc: 2,
        result: "clear",
        scene:
          "三个月后，第一批渔船沿着航图驶来。人们把这座城叫作「第二座灯塔」。\n每年冬天，母亲的名字会被念在开城名单的第一位。\n你留在塔顶，把光调到了最亮。",
      },
      end_close: {
        arc: 2,
        result: "clear",
        scene:
          "你锁上闸门，海水在身后合拢。\n回灯塔的路上，电台里传来一句很轻的谢谢。\n你把灯调得更亮了一些，让北方永远看得见。",
      },
      end_stay: {
        arc: 2,
        result: "clear",
        scene:
          "你留在城里当了维护员。鱼群每天绕着你的窗前游过，像一条不会断的航线。\n有人问起地表，你只说：这里也亮着灯。\n每年春天，你会浮上一次水面，替母亲看一眼太阳。",
      },
    },
  },
  {
    id: "demo2",
    title: "山鬼借春",
    genre: "志怪 · 四季奇谭",
    role: "阿芜",
    roles: ["阿芜"],
    rules: [
      { name: "阳寿", max: 100, initial: 100, description: "与山灵交易会折损阳寿，归零则化入山林。" },
      { name: "灵性", max: 100, initial: 60, description: "看懂山中之物的能力，过低会错过关键征兆。" },
      { name: "春意", max: 5, initial: 0, description: "收集到的春之痕迹，决定最终能让多少人过冬。" },
    ],
    arcs: [
      {
        title: "雪夜叩门",
        summary: "大雪封山三年，披鹿皮的姑娘来借一炉火。",
        chapter:
          "　　大雪封山第三年，村里再没有孩子出生。\n　　今夜有人叩门。阿芜提起油灯，门外站着一位披鹿皮的姑娘，眉梢挂着霜，怀里捧着一枝刚开的桃花。\n　　「我把春天弄丢了。」她说，「想借你家的火。」\n　　她身后的雪地上，没有脚印。",
      },
      {
        title: "山神旧祠",
        summary: "铜钟下压着一整个季节的风声。",
        chapter:
          "　　门里没有神像，只有一口倒扣的铜钟。\n　　钟下压着一整个季节的风声，靠近时能听见花开的声音。\n　　铜钟旁坐着一个人，披着旧鹿皮，脸被香灰糊住。\n　　他抬起头，叫阿芜——那是她母亲的名字。",
      },
      {
        title: "人间四月",
        summary: "一粒种子，决定山与村谁能等到春天。",
        chapter:
          "　　钟声响了。雪停的一刻，整座山的桃花同时开放，又同时落尽。\n　　守祠人化成一堆香灰，铜钟里滚出一枚种子，落在阿芜掌心，还是温的。\n　　山腰上能看见村里亮起的灯。白鹿说，种子只有一粒。\n　　种在山里，四季会回来；种在村里，人就能活过冬天。",
      },
    ],
    start: "s0",
    nodes: {
      s0: {
        arc: 0,
        scene:
          "大雪封山第三年，村里再没有孩子出生。\n今夜有人叩门。门外站着一位披鹿皮的姑娘，眉梢挂着霜，怀里捧着一枝刚开的桃花。\n「我把春天弄丢了。」她说，「想借你家的火。」\n她身后的雪地上，没有脚印。",
        choices: [
          { label: "请她进屋烤火", next: "n_fire", delta: [0, -5, 2] },
          { label: "让她在门外等，先问清来历", next: "n_ask", delta: [0, -3, 1] },
          { label: "关门，熄灯", next: "n_close", delta: [0, -2, 0] },
        ],
      },
      n_fire: {
        arc: 0,
        scene:
          "她把桃花插进米缸，缸里立刻漫出清水。火光中，她的影子是一只鹿。\n「山里的四季被谁偷走了。」她说，「没有春天，村子活不过这个冬天。」\n米缸里的水映出你母亲年轻时的脸。",
        choices: [
          { label: "答应帮她找回春天", next: "n_leave", delta: [0, -8, 3] },
          { label: "只求她留下这枝桃花", next: "n_leave", delta: [0, -4, 1] },
          { label: "【致命风险】叫来村里的老猎户", next: "dead_hunt", delta: [-100, -10, 1] },
        ],
      },
      n_ask: {
        arc: 0,
        scene:
          "姑娘说她叫白鹿，住在山神旧祠。她伸出手，掌心有一道冻裂的伤口，伤口里长出细小的青草。\n「借火不是白借，」她说，「我可以带你进山。」\n门外的风雪忽然停了，像在等你回答。",
        choices: [
          { label: "点灯，跟她进山", next: "n_leave", delta: [0, -6, 2] },
          { label: "先添柴，让她把话说完", next: "n_leave", delta: [0, -4, 3] },
          { label: "关门，熄灯", next: "n_close", delta: [0, -2, 0] },
        ],
      },
      n_close: {
        arc: 0,
        scene:
          "灯灭后，门外安静了很久。\n第二天早上，门槛上放着一枝冻僵的桃花，和一枚刻着鹿纹的铜铃。雪地上的脚印一路通向后山，脚印发着微光。",
        choices: [
          { label: "拿起铜铃，追进山里", next: "n_leave", delta: [0, -10, 2] },
          { label: "把桃花埋进院子", next: "n_leave", delta: [0, -3, 1] },
        ],
      },
      n_leave: {
        arc: 0,
        scene:
          "你们走了半夜。雪越下越小，路边开始出现开花的树，花瓣落在雪上不化。\n白鹿忽然停下，指着前方的旧祠：「门里没有神，只有一个把四季锁起来的人。」\n祠前的破鼓在风里轻轻晃。",
        choices: [
          { label: "推开旧祠大门", next: "e0", delta: [0, -8, 3] },
          { label: "先在祠外绕一圈，找别的入口", next: "e0", delta: [0, -5, 2] },
          { label: "【致命风险】敲响祠前的破鼓", next: "dead_drum", delta: [-100, -20, 1] },
        ],
      },
      e0: {
        arc: 0,
        result: "clear",
        nextArc: "a1s0",
        scene:
          "门里没有神像，只有一口倒扣的铜钟。钟下压着一整个季节的风声。\n白鹿在你身后轻轻说：「别让它看见你的影子。」\n烛火一齐朝你弯腰，像在行礼。",
      },
      dead_hunt: {
        arc: 0,
        result: "dead",
        scene:
          "老猎户带着火把和猎叉赶来。白鹿没有逃，只是看着你，眼里映出火光。\n那一夜，山里下起很大的雪。第二天，猎户们只在祠前找到一枝桃花和一枚铜铃。\n没有人记得敲门的是谁。",
      },
      dead_drum: {
        arc: 0,
        result: "dead",
        scene:
          "鼓响三声，整座山的雪都立了起来。你听见无数细小的声音在耳朵里开花。\n白鹿拉住你，可你已经听不见她说什么。\n最后落在你肩上的，是一片温热的桃花瓣。",
      },
      a1s0: {
        arc: 1,
        scene:
          "铜钟旁坐着一个人，披着旧鹿皮，脸被香灰糊住。他抬起头，叫你阿芜——那是你母亲的名字。\n他面前的香炉里插着四炷香，分别写着春夏秋冬，秋天的已经烧到底了。",
        choices: [
          { label: "上前认他", next: "a1_talk", delta: [0, -10, 2] },
          { label: "绕到铜钟后面，找钟绳", next: "a1_rope", delta: [0, -6, 3] },
          { label: "拉住白鹿往后退", next: "a1_back", delta: [0, -4, 1] },
        ],
      },
      a1_talk: {
        arc: 1,
        scene:
          "他说自己守了四十年四季，如今守不动了，才把春天藏进钟里。\n「你想带走春天，就得有人留下来替我。」\n香灰从他脸上簌簌落下，露出下面一张和你极像的脸。",
        choices: [
          { label: "答应留下", next: "a1_end", delta: [-15, -8, 3] },
          { label: "问他母亲的下落", next: "a1_end", delta: [0, -6, 2] },
          { label: "【致命风险】掀开他的鹿皮", next: "dead_mask", delta: [-100, -20, 1] },
        ],
      },
      a1_rope: {
        arc: 1,
        scene:
          "钟绳缠着红线和头发，每一缕都写着一个名字。\n你找到母亲的名字，绳子忽然烫得像火。旁边还有一缕，写着你自己的名字，线头是新的。",
        choices: [
          { label: "解开母亲那一缕，敲钟", next: "a1_end", delta: [-12, -10, 3] },
          { label: "把绳子全部割断", next: "a1_end", delta: [0, -8, 3] },
          { label: "把自己的那一缕也解开", next: "a1_end", delta: [-6, -12, 2] },
        ],
      },
      a1_back: {
        arc: 1,
        scene:
          "白鹿带你退到门口，祠里的烛火一齐朝你们弯腰。\n她说：「他要的不是春天，是一个愿意替他守冬的人。」\n门外的雪已经堆到门槛，像一道不肯散去的墙。",
        choices: [
          { label: "回到铜钟前，正面问他", next: "a1_end", delta: [0, -6, 2] },
          { label: "和白鹿一起离开旧祠", next: "a1_end", delta: [0, -4, 1] },
        ],
      },
      a1_end: {
        arc: 1,
        result: "clear",
        nextArc: "a2s0",
        scene:
          "钟声响了。雪停的一刻，整座山的桃花同时开放，又同时落尽。\n守祠人化成一堆香灰，铜钟里滚出一枚种子，落在你掌心，还是温的。\n白鹿站在门槛外，等你说出那一句话。",
      },
      dead_mask: {
        arc: 1,
        result: "dead",
        scene:
          "鹿皮滑落，下面什么都没有——不是空，是一整个冬天。\n冷从你的指尖一路爬到心口。你听见自己的名字被风吹散成一树的花。\n白鹿在很远的地方叫了一声，像鹿，也像人。",
      },
      a2s0: {
        arc: 2,
        scene:
          "你站在山腰，能看见村里亮起的灯。种子在掌心里发烫。\n白鹿说，种子只有一粒：种在山里，四季会回来，但村里今年没有收成；种在村里，人就能活过冬天，但山会彻底睡去。\n她说完，退后一步，把选择留给你。",
        choices: [
          { label: "把种子种在村里", next: "end_village", delta: [0, -12, 3] },
          { label: "把种子留在山上", next: "end_mountain", delta: [0, -8, 3] },
          { label: "掰开种子，一半山里一半村里", next: "end_split", delta: [-20, -20, 4] },
          { label: "【致命风险】吞下种子，自己变成春天", next: "dead_seed", delta: [-100, -40, 0] },
        ],
      },
      end_village: {
        arc: 2,
        result: "clear",
        scene:
          "开春时，村里的桃花开得比哪一年都好。\n白鹿每年都会来，在窗台上放一枝新桃，然后悄悄离开。\n多年以后，孩子们说，山上的雪一年比一年薄了。",
      },
      end_mountain: {
        arc: 2,
        result: "clear",
        scene:
          "山上的四季回来了，雪线退到很远的地方。\n你成了守祠人，每年惊蛰，都能听见村里传来孩子的笑声。\n铜钟底下，压着一枝永远不会谢的桃花。",
      },
      end_split: {
        arc: 2,
        result: "clear",
        scene:
          "春天分成了两半：山上有花，村里有粮，只是再没有人见过白鹿。\n多年以后，你在雪地里捡到一枚鹿角，角上缠着一根红线。\n那年的春天很长，长得像一场没有醒来的梦。",
      },
      dead_seed: {
        arc: 2,
        result: "dead",
        scene:
          "种子在你胸口发芽。你听见自己的骨骼一节节长成枝干，最后变成一棵开满桃花的树。\n村里人叫你山神。\n每年春天，都有一个披鹿皮的姑娘坐在树下，和你说很久的话。",
      },
    },
  },
];

function toBook(d: Demo): Book {
  return {
    id: d.id,
    title: d.title,
    roles: d.roles,
    rules: d.rules,
    source: "体验",
    updated: 0,
    nodes: [],
    chapters: d.arcs.map((a) => ({ title: a.title, text: a.chapter })),
    arcs: d.arcs.map((a, i) => ({
      title: a.title,
      start: i,
      summary: a.summary,
    })),
    prepared: d.arcs.length,
  };
}

export const demos: Book[] = demosData.map(toBook);

export function isDemo(book: Book) {
  return book.source === "体验";
}

function turnFrom(
  demo: Demo,
  book: Book,
  id: string,
  stats: number[],
): Turn {
  const node = demo.nodes[id];
  if (!node) throw new Error("体验剧本缺少节点：" + id);
  return {
    scene: node.scene,
    options: node.choices?.map((c) => c.label) ?? [],
    stats,
    memory: `${demo.title} · ${demo.arcs[node.arc].title}`,
    end: node.result ?? "play",
    arc: node.arc,
    point: id,
  };
}

export function demoTurn(
  book: Book,
  parent: Step | undefined,
  action: string,
): Turn {
  const demo = demosData.find((d) => d.id === book.id);
  if (!demo) throw new Error("未找到体验剧本");
  const initial = book.rules.map((r) => r.initial);
  const clamp = (values: number[]) =>
    values.map((v, i) => Math.max(0, Math.min(book.rules[i].max, v)));
  if (!parent) return turnFrom(demo, book, demo.start, initial);
  const current = demo.nodes[parent.point ?? demo.start];
  const stats = clamp(parent.stats);
  if (parent.end === "clear") {
    if (!current?.nextArc) return turnFrom(demo, book, parent.point!, stats);
    return turnFrom(demo, book, current.nextArc, stats);
  }
  const choice =
    current.choices?.find((c) => c.label === action.trim()) ??
    current.choices?.[0];
  if (!choice) throw new Error("该节点已经没有可选行动");
  const next = choice.delta
    ? clamp(stats.map((v, i) => v + (choice.delta![i] ?? 0)))
    : stats;
  return turnFrom(demo, book, choice.next, next);
}

export type { Demo };
