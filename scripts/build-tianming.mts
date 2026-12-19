/**
 * 一次性生成《请活到天明时分》的内置可玩结构。
 * 运行：MOONSHOT_API_KEY=... node --experimental-strip-types scripts/build-tianming.mts
 * 产物：src/tianmingPlan.ts（篇章、角色、数值、开局节点）
 * 密钥只从环境变量读取，不写入任何文件。
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { parseChapters } from "../src/parse.ts";

const KEY = process.env.MOONSHOT_API_KEY;
if (!KEY) {
  console.error("缺少 MOONSHOT_API_KEY");
  process.exit(1);
}
const BASE = (process.env.MOONSHOT_BASE || "https://api.moonshot.cn/v1").replace(/\/$/, "");
const MODEL = process.env.MOONSHOT_MODEL || "kimi-k3";

const raw = readFileSync("public/novel-tianming.txt", "utf8");
const chapters = parseChapters(raw);
console.log(`解析到 ${chapters.length} 章，${chapters.reduce((n, c) => n + c.text.length, 0)} 字符`);

// 边界由章节标题中的副本前缀与卷间过渡人工核对得到（下标从 0 开始，end 不含）。
const ARCS = [
  { start: 0, end: 20, hint: "新手副本：老旧大楼、穿黑袄红绣花鞋的女鬼素霞，退房、编号、敲门声与生存游戏规则" },
  { start: 20, end: 47, hint: "海上副本「溟神祭」：渔村祭祀、后视镜与镜中鬼、浴缸、溺亡、海鲜米粉、海钓与分食真相" },
  { start: 47, end: 94, hint: "山村副本「带我回家」：坏邻居、鬼打墙、齐家姐妹、悬崖、三具尸骨、怨鬼与暴雨绝境" },
  { start: 94, end: 137, hint: "恋爱综艺副本「死亡录制」：约会任务、嘉宾刘辉/何飒、高跟鞋、梦魇、守墓人、隧道与诀别" },
  { start: 137, end: 242, hint: "度假村副本「晴天度假村」：血腥玛丽、柜中人、七名死者、家庭相册、通风管道、乩身与终斗通关，含复盘" },
  { start: 242, end: 291, hint: "校园副本「智体运！」：操场跑道、计分淘汰、娃娃、机房、村庄奖品、陷阱与理性博弈" },
  { start: 291, end: 338, hint: "职场展馆副本「顺流而行」：新员工、密室、玻璃、员工信、特展、挑拨、天井与救援，原文在危机中未完结" },
];

let totalTokens = 0;
async function ask(task: string, payload: unknown, maxTokens = 8192): Promise<any> {
  const body = {
    model: MODEL,
    messages: [
      { role: "system", content: "你是中文互动小说结构编辑，只输出合规的 JSON 对象，不输出 Markdown 或分析。" },
      { role: "user", content: `${task}\n\n材料 JSON：\n${JSON.stringify(payload)}` },
    ],
    max_tokens: maxTokens,
    response_format: { type: "json_object" },
  };
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BASE}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(240000),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status} ${text.slice(0, 300)}`);
      const data = JSON.parse(text);
      totalTokens += data.usage?.total_tokens ?? 0;
      const content: string = data.choices?.[0]?.message?.content ?? "";
      const json = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/gi, ""));
      console.log(`  ✓ tokens=${data.usage?.total_tokens} 累计=${totalTokens}`);
      return json;
    } catch (e) {
      last = e;
      console.warn(`  第 ${attempt + 1} 次失败：${(e as Error).message?.slice(0, 160)}`);
      await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
    }
  }
  throw last;
}

function arcPayload(start: number, end: number, hint: string) {
  const list = chapters.slice(start, end);
  const titles = list.map((c, i) => `${start + i + 1}. ${c.title}`);
  // 每章只取开头节选；总量超限时压缩，保证单次输入可控。
  let leadLen = 240;
  let leads = list.map((c) => c.text.replace(/[　\s]+/g, " ").slice(0, leadLen));
  let joined = leads.join("");
  while (joined.length > 16000 && leadLen > 70) {
    leadLen = Math.floor(leadLen * 0.7);
    leads = list.map((c) => c.text.replace(/[　\s]+/g, " ").slice(0, leadLen));
    joined = leads.join("");
  }
  return {
    篇章定位: hint,
    章节范围: `解析下标 ${start}–${end - 1}（第 ${start + 1} 至 ${end} 节，含原文编号跳号）`,
    章节标题: titles,
    每章节选: leads,
    开篇: list[0].text.replace(/[　\s]+/g, " ").slice(0, 2200),
    结尾: list[list.length - 1].text.replace(/[　\s]+/g, " ").slice(-2200),
  };
}

console.log("① 逐篇生成概要（本地识别边界，不发送全书）");
const CKPT = "scripts/.tianming-checkpoint.json";
const ckpt: {
  arcs: { title: string; start: number; summary: string }[];
  roles?: string[];
  rules?: any[];
  seed?: any;
} = existsSync(CKPT)
  ? JSON.parse(readFileSync(CKPT, "utf8"))
  : { arcs: [] };
const saveCkpt = () => writeFileSync(CKPT, JSON.stringify(ckpt, null, 2), "utf8");
const arcs = ckpt.arcs;
for (const a of ARCS) {
  if (arcs.some((x) => x.start === a.start)) {
    console.log(`- 篇章 @${a.start} 已在断点中，跳过`);
    continue;
  }
  process.stdout.write(`- 篇章 @${a.start} `);
  const r = await ask(
    `请根据材料整理无限流惊悚小说《请活到天明时分》的一个可玩篇章。返回：
{"title":"4到12字篇章名，优先沿用材料中的副本名","summary":"600字以内，写清副本目标与规则、关键场景与恐怖设定、主要人物、核心反转、通关或阶段结局；若材料显示原文未完结，明确说明故事停在什么危机","keyEvents":["5到10个关键事件，按顺序"],"roles":["本篇真实出场的重要角色名"]}
只能使用材料支持的事实，不要编造材料之外的结局。`,
    arcPayload(a.start, a.end, a.hint),
    16000,
  );
  if (typeof r.title !== "string" || typeof r.summary !== "string") throw new Error("篇章结果缺少字段");
  arcs.push({ title: r.title.trim().slice(0, 20), start: a.start, summary: r.summary.trim().slice(0, 800) });
  arcs.sort((x, y) => x.start - y.start);
  saveCkpt();
}

console.log("② 生成全局角色与数值");
let roles: string[] = ckpt.roles ?? [];
let rules: any[] = ckpt.rules ?? [];
if (!roles.length || rules.length < 3) {
  const global = await ask(
    `这是无限流+微惊悚+原创副本小说《请活到天明时分》。主角邵澜冷静聪明，队伍成员包括彭步野、李书晏、赵梓芮、崔浩凯等，副本中还有素霞、徐小彩、宋丽茹、何飒、欧阳等角色。请为互动游戏生成：
{"roles":["8到12个真实重要、可被玩家扮演的角色，邵澜必须第一，其余按重要性排序，用正式中文名"],"rules":[{"name":"属性名","max":100,"initial":初值整数,"description":"含义、在什么情况下变化、恢复方式、危险阈值与失败后果"}]}
要求：4到6项属性，必须包含名为“生命”的属性（初值为正，归零即死亡），并体现无限流生存（如体力/精力、理智或污染、生存积分）。所有 max 为1到100的整数，initial 不超过 max，description 80字内且贴合原作。不要输出属性以外的解释。`,
    { 书名: "请活到天明时分", 篇章: arcs, 开头: chapters[1]?.text.slice(0, 2500) },
  );
  roles = global.roles;
  rules = global.rules.map((r: any) => ({
    name: String(r.name).slice(0, 8),
    max: Math.max(1, Math.min(100, Math.round(r.max))),
    initial: Math.max(0, Math.min(100, Math.round(r.initial))),
    description: String(r.description).slice(0, 120),
  }));
  if (!roles.length || rules.length < 3 || !rules.some((r: any) => r.name === "生命"))
    throw new Error("全局结果不完整：" + JSON.stringify(global).slice(0, 300));
  ckpt.roles = roles;
  ckpt.rules = rules;
  saveCkpt();
}

console.log("③ 生成零 token 开局节点");
let seed: any = ckpt.seed;
if (!seed?.scene || !Array.isArray(seed.options) || seed.options.length < 2) {
  seed = await ask(
    `为互动小说生成“开局第一眼”。玩家将扮演邵澜。请依据给定的第1-2章原文开头改写，不要照抄整段，保留核心情境：被水滴声吵醒、躺在肮脏恶臭的陌生沙发上、这里不是他家，随后生存游戏的宣告到来。
返回 {"scene":"450到700字的开场正文，第三人称贴着邵澜视角，有环境、感官、悬念，结尾停在第一个需要抉择的处境并用一句话提问","options":["3个代价与风格不同的初始行动，12到30字"],"memory":"300字内的初始事实：处境、已知规则、自身状态与在场人物，不得剧透后续副本"}。
只返回 JSON，字段必须完整。`,
    {
      书名: "请活到天明时分",
      角色: roles[0],
      数值: rules,
      原文: [chapters[1]?.text, chapters[2]?.text].map((t) => t?.slice(0, 3200)).join("\n\n"),
    },
  );
  if (!seed.scene || !Array.isArray(seed.options) || seed.options.length < 2) throw new Error("开局节点不完整");
  ckpt.seed = seed;
  saveCkpt();
}

const plan = {
  roles,
  rules,
  arcs,
  seed: {
    id: "tianming-seed-v1",
    action: "进入故事",
    role: roles[0],
    arc: 0,
    scene: String(seed.scene),
    options: seed.options.map((o: unknown) => String(o)).slice(0, 4),
    stats: rules.map((r: any) => r.initial),
    memory: String(seed.memory ?? "").slice(0, 1200),
    end: "play" as const,
  },
};

const out = `// 由 scripts/build-tianming.mts 调用模型一次性生成，请勿手动编辑。
import type { Rule, Step } from "./types";

export interface TianmingPlan {
  roles: string[];
  rules: Rule[];
  arcs: { title: string; start: number; summary: string }[];
  seed: Step;
}

export const tianmingPlan: TianmingPlan = ${JSON.stringify(plan, null, 2)};
`;
writeFileSync("src/tianmingPlan.ts", out, "utf8");
if (existsSync(CKPT)) unlinkSync(CKPT);
console.log(`完成，总 token 约 ${totalTokens}，已写入 src/tianmingPlan.ts（${(out.length / 1024).toFixed(1)} KB）`);
