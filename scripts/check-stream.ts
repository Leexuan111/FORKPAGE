/**
 * SSE 分帧、三家协议事件归一化、流式片段提取与用量 CSV 的纯函数校验。
 * 运行：npm run check:stream（经 esbuild 打包后在 node 执行）
 */
import {
  accumulate,
  createStreamState,
  extractPartialString,
  splitSse,
  type SseEvent,
  type StreamState,
} from "../src/stream";
import { buildUsageCsv } from "../src/usage";

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (cond) console.log("✓", msg);
  else {
    failures++;
    console.error("✗", msg);
  }
};

/* ---------- splitSse：分帧 / 半包 / CRLF / 注释 ---------- */
const full = splitSse('data: {"a":1}\n\ndata: {"b":2}\n\n');
assert(full.events.length === 2, "splitSse 切出两个事件");
assert(full.rest === "", "完整 buffer 无残留");

const half = splitSse('data: {"a":1}\n\ndata: {"b":');
assert(half.events.length === 1, "半包只产出完整事件");
assert(half.rest.includes('{"b"'), "截断内容留在 rest 等待拼接");

const crlf = splitSse('data: {"x":1}\r\n\r\n');
assert(crlf.events[0]?.data === '{"x":1}', "兼容 CRLF 换行");

const comment = splitSse(": ping\n\ndata: {}\n\n");
assert(comment.events.length === 1, "忽略 SSE 注释行");

/* ---------- 仿真分块喂入 ---------- */
function runStream(
  format: "Chat" | "Responses" | "Anthropic",
  chunks: string[],
): StreamState {
  const state = createStreamState();
  let buffer = "";
  const drain = (events: SseEvent[]) => {
    for (const ev of events) accumulate(format, ev, state);
  };
  for (const chunk of chunks) {
    buffer += chunk;
    const framed = splitSse(buffer);
    buffer = framed.rest;
    drain(framed.events);
  }
  if (buffer.trim()) drain(splitSse(`${buffer}\n\n`).events);
  return state;
}

/* ---------- Chat Completions ---------- */
const chat = runStream("Chat", [
  'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
  'data: {"choices":[{"delta":{"content":"你好，"}}]}\n\n',
  'data: {"choices":[{"delta":{"content":"世界"},"finish_reason":null}]}\n\n',
  'data: {"choices":[{"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":11,"completion_tokens":7,"total_tokens":18}}\n\n',
  "data: [DONE]\n\n",
]);
assert(chat.text === "你好，世界", `Chat 增量文本拼接（实际：${chat.text}）`);
assert(chat.done === true, "Chat 收到 [DONE] 标记结束");
assert(
  chat.usage?.prompt === 11 &&
    chat.usage.completion === 7 &&
    chat.usage.total === 18,
  "Chat 末块 usage 归一化",
);
assert(chat.stopReason === "stop", "Chat 记录 stop 原因");

const chatLength = runStream("Chat", [
  'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n',
]);
assert(chatLength.stopReason === "length", "Chat length 识别为截断");

/* ---------- Anthropic Messages ---------- */
const anthropic = runStream("Anthropic", [
  'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":22,"output_tokens":1}}}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"清晨"}}\n\n',
  'event: ping\ndata: {"type":"ping"}\n\n',
  'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"的雾"}}\n\n',
  'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":9}}\n\n',
  'event: message_stop\ndata: {"type":"message_stop"}\n\n',
]);
assert(anthropic.text === "清晨的雾", "Anthropic 增量文本拼接");
assert(anthropic.done === true, "Anthropic message_stop 标记结束");
assert(
  anthropic.usage?.prompt === 22 &&
    anthropic.usage.completion === 9 &&
    anthropic.usage.total === 31,
  "Anthropic 两段 usage 合并（input 22 + output 9 = 31）",
);
assert(anthropic.stopReason === "end_turn", "Anthropic stop_reason 记录");

/* ---------- Responses ---------- */
const responses = runStream("Responses", [
  'event: response.output_text.delta\ndata: {"type":"response.output_text.delta","delta":"岔"}\n\n',
  'data: {"type":"response.output_text.delta","delta":"页"}\n\n',
  'event: response.completed\ndata: {"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":3,"output_tokens":4,"total_tokens":7}}}\n\n',
]);
assert(responses.text === "岔页", "Responses 增量文本拼接（无 event 行时读 type）");
assert(responses.done === true, "Responses completed 标记结束");
assert(responses.usage?.total === 7, "Responses usage 归一化");

const responsesIncomplete = runStream("Responses", [
  'data: {"type":"response.incomplete"}\n\n',
]);
assert(
  responsesIncomplete.stopReason === "incomplete",
  "Responses incomplete 识别为截断",
);

/* ---------- 错误事件 ---------- */
const errored = runStream("Chat", [
  'data: {"error":{"message":"boom"}}\n\n',
]);
assert(errored.error === "boom", "协议内 error 事件提取消息");

/* ---------- 流式 scene 片段提取 ---------- */
const partial = extractPartialString(
  '{"scene":"第一段\\n继续说，\\"快跑\\"',
  "scene",
);
assert(
  partial === '第一段\n继续说，"快跑"',
  `未闭合 JSON 的 scene 反转义（实际：${JSON.stringify(partial)}）`,
);
assert(
  extractPartialString('{"options":["a"]', "scene") === "",
  "没有目标字段时返回空串",
);

/* ---------- CSV ---------- */
const csv = buildUsageCsv([
  {
    ts: new Date("2025-01-02T03:04:05.000Z").getTime(),
    kind: "turn",
    model: "m,1",
    prompt: 1,
    completion: 2,
    total: 3,
    bookId: "b1",
  },
  { ts: 0, kind: "test", model: "m", prompt: 0, completion: 0, total: 0 },
]);
assert(csv.startsWith("\uFEFF"), "CSV 带 UTF-8 BOM");
const lines = csv.split("\r\n");
assert(lines[0].split(",").length === 7, "CSV 表头为 7 列");
assert(lines.length === 3, "CSV 含表头 + 2 行记录");
assert(lines[1].includes('"m,1"'), "含逗号的模型名被引号包裹");
assert(lines[1].endsWith("b1"), "书籍 ID 位于末列");
assert(lines[2].split(",").length === 7, "无 bookId 记录仍为 7 列（末列空）");

if (failures) {
  console.error(`\n✗ check:stream 失败 ${failures} 项`);
  process.exit(1);
}
console.log("\n✓ check:stream 全部通过");
