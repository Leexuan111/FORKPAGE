/**
 * SSE 流式解析与三家协议事件归一化（纯函数，可在 node 校验脚本中直接运行）。
 * 不依赖 DOM/fetch：request() 负责喂入解码后的文本块。
 */

export type SseEvent = { event?: string; data: string };

/**
 * 按 SSE 空行分帧。buffer 可能截断在半条事件中，因此返回 rest 供下次拼接。
 * 兼容 CRLF；以 ":" 开头的注释行与无 data 的事件被忽略。
 */
export function splitSse(buffer: string): {
  events: SseEvent[];
  rest: string;
} {
  const normalized = buffer.replace(/\r\n?/g, "\n");
  const chunks = normalized.split("\n\n");
  const rest = chunks.pop() ?? "";
  const events: SseEvent[] = [];
  for (const chunk of chunks) {
    let event: string | undefined;
    const dataLines: string[] = [];
    for (const line of chunk.split("\n")) {
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        event = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).replace(/^ /, ""));
      }
    }
    if (dataLines.length) events.push({ event, data: dataLines.join("\n") });
  }
  return { events, rest };
}

export type StreamUsage = {
  prompt: number;
  completion: number;
  total: number;
};

export type StreamState = {
  /** 累积的正文文本 */
  text: string;
  /** 合并 message_start/message_delta 等分段后的用量 */
  usage?: StreamUsage;
  /** 收到终止事件（[DONE] / message_stop / response.completed） */
  done: boolean;
  /** 长度截断原因（finish_reason=length / max_tokens / incomplete） */
  stopReason?: string;
  /** 协议内错误事件的消息 */
  error?: string;
};

export function createStreamState(): StreamState {
  return { text: "", done: false };
}

function asRecord(v: unknown): Record<string, unknown> | undefined {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : undefined;
}

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/** 合并用量：后到的非零字段覆盖/补齐先前值（Anthropic 用量分两段到达）。 */
function mergeUsage(
  prev: StreamUsage | undefined,
  next: Partial<StreamUsage>,
): StreamUsage {
  const prompt = next.prompt || prev?.prompt || 0;
  const completion = next.completion || prev?.completion || 0;
  // total 永远按当前分段合并后的 prompt+completion 重算，除非协议显式给出。
  const total = next.total || prompt + completion;
  return { prompt, completion, total };
}

/**
 * 把一条 SSE 事件累积进 state（就地修改并返回）。
 * format 与 Config.format 对应：Chat / Anthropic / Responses。
 */
export function accumulate(
  format: "Chat" | "Responses" | "Anthropic",
  ev: SseEvent,
  state: StreamState,
): StreamState {
  if (ev.data.trim() === "[DONE]") {
    state.done = true;
    return state;
  }
  let obj: unknown;
  try {
    obj = JSON.parse(ev.data);
  } catch {
    return state; // 心跳或非 JSON 帧忽略
  }
  const root = asRecord(obj);
  if (!root) return state;
  const type = typeof root.type === "string" ? root.type : ev.event;

  if (format === "Chat") {
    const choice = asRecord((root.choices as unknown[])?.[0]);
    const delta = asRecord(choice?.delta);
    const piece = delta?.content;
    if (typeof piece === "string") state.text += piece;
    if (typeof choice?.finish_reason === "string")
      state.stopReason = choice.finish_reason;
    const u = asRecord(root.usage);
    if (u) {
      const prompt = num(u.prompt_tokens);
      const completion = num(u.completion_tokens);
      if (prompt || completion || num(u.total_tokens))
        state.usage = mergeUsage(state.usage, {
          prompt,
          completion,
          total: num(u.total_tokens) || prompt + completion,
        });
    }
    if (root.error) {
      const e = asRecord(root.error);
      state.error =
        typeof e?.message === "string" ? e.message : "模型流式返回错误";
    }
    return state;
  }

  if (format === "Anthropic") {
    if (type === "message_start") {
      const msg = asRecord(root.message);
      const u = asRecord(msg?.usage);
      if (u)
        state.usage = mergeUsage(state.usage, {
          prompt: num(u.input_tokens),
          completion: num(u.output_tokens),
        });
    } else if (type === "content_block_delta") {
      const delta = asRecord(root.delta);
      if (delta?.type === "text_delta" && typeof delta.text === "string")
        state.text += delta.text;
    } else if (type === "message_delta") {
      const delta = asRecord(root.delta);
      if (typeof delta?.stop_reason === "string")
        state.stopReason = delta.stop_reason;
      const u = asRecord(root.usage);
      if (u)
        state.usage = mergeUsage(state.usage, {
          completion: num(u.output_tokens),
        });
    } else if (type === "message_stop") {
      state.done = true;
    } else if (type === "error") {
      const e = asRecord(root.error);
      state.error =
        typeof e?.message === "string" ? e.message : "模型流式返回错误";
    }
    return state;
  }

  // Responses
  if (type === "response.output_text.delta") {
    if (typeof root.delta === "string") state.text += root.delta;
  } else if (type === "response.completed") {
    const resp = asRecord(root.response);
    if (resp?.status === "incomplete") state.stopReason = "incomplete";
    const u = asRecord(resp?.usage) ?? asRecord(root.usage);
    if (u)
      state.usage = mergeUsage(state.usage, {
        prompt: num(u.input_tokens),
        completion: num(u.output_tokens),
        total: num(u.total_tokens),
      });
    state.done = true;
  } else if (type === "response.incomplete") {
    state.stopReason = "incomplete";
    state.done = true;
  } else if (type === "error" || type === "response.failed") {
    const resp = asRecord(root.response);
    const e = asRecord(root.error) ?? asRecord(resp?.error);
    state.error = typeof e?.message === "string" ? e.message : "模型流式返回错误";
  }
  return state;
}

/**
 * 从可能尚未闭合的 JSON 文本中尽力取出某个字符串字段（如流式生成中的 scene）。
 * 先按转义规则截到当前尾部，再用 JSON.parse 还原 \n、\" 等转义；失败时回退原文。
 */
export function extractPartialString(text: string, key: string): string {
  const re = new RegExp(`"${key}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)`);
  const m = re.exec(text);
  if (!m) return "";
  try {
    return JSON.parse(`"${m[1]}"`) as string;
  } catch {
    return m[1]
      .replace(/\\n/g, "\n")
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, "\\");
  }
}
