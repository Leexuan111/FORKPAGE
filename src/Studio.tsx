import { useEffect, useRef, useState } from "react";
import { analyze, create } from "./ai";
import type { Book, Chapter, Config, Plan, Run, Save } from "./types";

type Props = {
  file?: File;
  config: Config;
  run: Run;
  save: Save;
  settings: () => void;
};
const encodings = ["UTF-8", "GB18030", "UTF-16LE", "UTF-16BE"];

function detect(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 254) return "UTF-16LE";
  if (bytes[0] === 254 && bytes[1] === 255) return "UTF-16BE";
  if (bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191) return "UTF-8";
  const zeros = [0, 0];
  for (let i = 0; i < Math.min(4096, bytes.length); i++) {
    if (!bytes[i]) zeros[i % 2]++;
  }
  if (zeros[0] > zeros[1] * 2) return "UTF-16BE";
  if (zeros[1] > zeros[0] * 2) return "UTF-16LE";
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return "UTF-8";
  } catch {
    return "GB18030";
  }
}

const heading =
  /^(?:[【《\[]?\s*(?:第\s*[零〇一二两三四五六七八九十百千万廿卅0-9０-９]+\s*[章节卷回部篇集]|卷[一二三四五六七八九十0-9]+|序章|序言|楔子|前言|引子|番外|尾声|终章|后记|大结局|chapter\s+\d+)|序$)/i;

function parse(text: string): Chapter[] {
  text = text.replace(/\r\n?/g, "\n").trim();
  if (!text) return [];
  const chapters: Chapter[] = [];
  let title = "",
    start = 0;
  function flush(end: number) {
    const body = text.slice(start, end).trim();
    if (title && body) chapters.push({ title, text: body });
    else if (body) chapters.push({ title: "卷首", text: body });
  }
  for (const match of text.matchAll(/^.{1,80}$/gm)) {
    const line = match[0].trim();
    if (!heading.test(line)) continue;
    const previous = title;
    const count = chapters.length;
    flush(match.index);
    // 连续标题（例如卷名与章名）归在同一章，避免空正文。
    title =
      previous && chapters.length === count ? `${previous} · ${line}` : line;
    start = match.index! + match[0].length;
  }
  if (title) {
    if (text.slice(start).trim()) flush(text.length);
    else chapters.push({ title, text: title });
    return chapters;
  }
  while (start < text.length) {
    let end = Math.min(start + 4000, text.length);
    if (end < text.length) {
      const paragraph = text.lastIndexOf("\n", end);
      if (paragraph > start + 1500) end = paragraph + 1;
      else if (/[\uDC00-\uDFFF]/.test(text[end])) end++;
    }
    const body = text.slice(start, end).trim();
    if (body)
      chapters.push({ title: `临时章节 ${chapters.length + 1}`, text: body });
    start = end;
  }
  return chapters;
}

function localPlan(): Plan {
  return {
    arcs: [{ title: "全篇", start: 0, summary: "" }],
    roles: [],
    rules: [],
  };
}

function book(
  source: Book["source"],
  title: string,
  chapters: Chapter[],
  plan: Plan,
): Book {
  return {
    ...plan,
    title: title.trim(),
    source,
    chapters,
    id: crypto.randomUUID(),
    updated: Date.now(),
    nodes: [],
  };
}

function ImportText({
  file,
  config,
  run,
  save,
  settings,
}: Props & { file: File }) {
  const [title, setTitle] = useState(file.name.replace(/\.txt$/i, ""));
  const [encoding, setEncoding] = useState("");
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [index, setIndex] = useState(0);
  const [plan, setPlan] = useState(localPlan);
  const [analyzed, setAnalyzed] = useState(false);
  const [cut, setCut] = useState(0);
  const bytes = useRef<Uint8Array | null>(null);
  const runner = useRef(run);
  runner.current = run;

  function decode(data: Uint8Array, codec: string) {
    setEncoding(codec);
    setChapters(parse(new TextDecoder(codec).decode(data)));
    setIndex(0);
    setCut(0);
    setPlan(localPlan());
    setAnalyzed(false);
  }

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      runner.current(async (signal) => {
        const data = new Uint8Array(await file.arrayBuffer());
        if (!active || signal.aborted) return;
        bytes.current = data;
        decode(data, detect(data));
      });
    });
    return () => {
      active = false;
    };
  }, [file]);

  const chapter = chapters[index];
  const { arcs } = plan;
  const size = chapters.reduce((n, c) => n + c.text.length + c.title.length, 0);
  function revise(next: Plan["arcs"]) {
    setPlan({ ...plan, arcs: next });
  }
  function changeChapter(split: boolean) {
    const next = chapters.slice();
    const following = next[index + 1];
    if (split) {
      next.splice(
        index,
        1,
        { ...chapter, text: chapter.text.slice(0, cut) },
        { title: chapter.title + "（续）", text: chapter.text.slice(cut) },
      );
    } else {
      next.splice(index, 2, {
        ...chapter,
        text: `${chapter.text}\n\n${following.title}\n${following.text}`,
      });
    }
    setChapters(next);
    setCut(0);
    revise(
      arcs
        .filter((a) => split || a.start !== index + 1)
        .map((a) =>
          a.start > index ? { ...a, start: a.start + (split ? 1 : -1) } : a,
        ),
    );
  }
  function analyzeBook() {
    run(async (signal) => {
      const result = await analyze(config, chapters, signal);
      if (signal.aborted) return;
      if (
        result.arcs[0]?.start !== 0 ||
        result.arcs.some(
          (a, i) =>
            !Number.isInteger(a.start) ||
            a.start >= chapters.length ||
            (i > 0 && a.start <= result.arcs[i - 1].start),
        )
      ) {
        throw new Error("AI 返回的篇界无效，请重试或手动分篇。");
      }
      setPlan(result);
      setAnalyzed(true);
    });
  }

  return (
    <div className="stack">
      <div className="row">
        <label style={{ flex: "2 1 190px", minWidth: 0 }}>
          书名
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label style={{ flex: "1 1 150px" }}>
          编码 · 乱码时切换
          <select
            value={encoding}
            disabled={!encoding}
            onChange={(e) => decode(bytes.current!, e.target.value)}
          >
            {encodings.map((c) => (
              <option key={c} value={c}>
                {c === "GB18030" ? "GBK / GB18030" : c}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!chapter ? (
        <span>
          {encoding
            ? "没有读到正文，请检查文件或切换编码。"
            : "正在读取本地文件…"}
        </span>
      ) : (
        <>
          <label>
            本地目录 · {chapters.length} 章 / 约 {size.toLocaleString()} 字符
            <select
              value={index}
              onChange={(e) => {
                setIndex(Number(e.target.value));
                setCut(0);
              }}
            >
              {chapters.map((c, i) => (
                <option key={i} value={i}>
                  {i + 1} · {c.title}
                </option>
              ))}
            </select>
          </label>
          <textarea
            key={`${encoding}-${index}`}
            aria-label="章节原文"
            rows={7}
            readOnly
            value={chapter.text}
            style={{ lineHeight: 1.8 }}
            onSelect={(e) => setCut(e.currentTarget.selectionStart)}
          />
          <div className="row">
            <button
              className="light"
              disabled={
                !cut ||
                !chapter.text.slice(0, cut).trim() ||
                !chapter.text.slice(cut).trim()
              }
              onClick={() => changeChapter(true)}
            >
              从光标处分章
            </button>
            <button
              className="light"
              disabled={!chapters[index + 1]}
              onClick={() => changeChapter(false)}
            >
              合并下一章
            </button>
          </div>
          <small>
            切换编码会重新解析并清除修订。直接入架不联网。AI 分篇将向{" "}
            {config.model || "所选模型"} 发送全书分析材料，按原文粗估约{" "}
            {Math.ceil(size / 1000)} 千输入 token，实际用量以服务商为准。
          </small>
          <div className="row">
            <button onClick={analyzeBook}>
              {analyzed ? "重新分析并替换分篇" : "确认发送 · AI 分篇"}
            </button>
            <button className="light" onClick={settings}>
              模型设置
            </button>
          </div>
          <strong>篇章修订 · {arcs.length} 篇</strong>
          {arcs.map((a, i) => {
            const end = arcs[i + 1]?.start ?? chapters.length;
            const min = i ? arcs[i - 1].start + 1 : 0;
            return (
              <div
                key={i}
                className="stack"
                style={{ borderLeft: "3px solid", paddingLeft: 12 }}
              >
                <div className="row">
                  <input
                    aria-label={`第 ${i + 1} 篇篇名`}
                    style={{ flex: "2 1 140px", minWidth: 0 }}
                    value={a.title}
                    onChange={(e) =>
                      revise(
                        arcs.map((item, j) =>
                          j === i ? { ...a, title: e.target.value } : item,
                        ),
                      )
                    }
                  />
                  <select
                    aria-label={`第 ${i + 1} 篇起章`}
                    style={{ flex: "1 1 120px" }}
                    disabled={!i}
                    value={a.start}
                    onChange={(e) =>
                      revise(
                        arcs.map((item, j) =>
                          j === i
                            ? { ...a, start: Number(e.target.value) }
                            : item,
                        ),
                      )
                    }
                  >
                    {Array.from({ length: i ? end - min : 1 }, (_, j) => (
                      <option key={j} value={min + j}>
                        从第 {min + j + 1} 章起
                      </option>
                    ))}
                  </select>
                  <span>至第 {end} 章</span>
                  {i > 0 && (
                    <button
                      className="light"
                      onClick={() => revise(arcs.filter((_, j) => i !== j))}
                    >
                      并入上篇
                    </button>
                  )}
                </div>
                {a.summary && <small>{a.summary}</small>}
              </div>
            );
          })}
          <div className="row">
            <button
              className="light"
              disabled={arcs.some((a) => a.start === index)}
              onClick={() =>
                revise(
                  [
                    ...arcs,
                    { start: index, title: chapter.title, summary: "" },
                  ].sort((a, b) => a.start - b.start),
                )
              }
            >
              从第 {index + 1} 章另起一篇
            </button>
            <button
              className="red"
              disabled={!title.trim() || arcs.some((a) => !a.title.trim())}
              onClick={() =>
                run(async (signal) => {
                  if (!signal.aborted)
                    await save(book("导入", title, chapters, plan));
                })
              }
            >
              {analyzed ? "确认分篇并入架" : "本地直接入架"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const choices = [
  [
    "题材",
    "悬疑",
    "玄幻",
    "仙侠",
    "都市",
    "科幻",
    "末世",
    "无限流",
    "历史",
    "言情",
    "自由设定",
  ],
  ["视角", "第三人称", "第一人称", "第二人称"],
  ["节奏", "层层推进", "紧张明快", "舒缓细腻"],
  ["结局", "自然收束", "圆满", "留有遗憾", "反转"],
];

function Compose({ config, run, save, settings }: Props) {
  const [options, setOptions] = useState(choices.map((c) => c[1]));
  const [details, setDetails] = useState("");
  function generate() {
    const idea = [
      ...choices.map(([label], i) => `${label}：${options[i]}`),
      details.trim(),
    ].join("\n");
    run(async (signal) => {
      const result = await create(config, idea, signal);
      if (!signal.aborted)
        await save(book("原创", result.title, result.chapters, localPlan()));
    });
  }
  return (
    <div className="stack">
      <div className="row">
        {choices.map(([label, ...values], i) => (
          <label key={label} style={{ flex: "1 1 130px" }}>
            {label}
            <select
              value={options[i]}
              onChange={(e) =>
                setOptions(
                  options.map((v, j) => (i === j ? e.target.value : v)),
                )
              }
            >
              {values.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <label>
        故事细节（选填）
        <textarea
          rows={6}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="一句灵感也可以：一位能听见遗物说话的钟表匠，每修好一只表就会失去一段记忆。\n还可以补充背景、人物、核心冲突、情感线或不希望出现的内容。"
        />
      </label>
      <small>
        将使用 {config.model || "所选模型"} 创作一部有完整结局的短篇，约 3–5
        章，完成后自动入架。
      </small>
      <div className="row">
        <button className="red" onClick={generate}>
          生成短篇并入架
        </button>
        <button className="light" onClick={settings}>
          模型设置
        </button>
      </div>
    </div>
  );
}

export default function Studio(props: Props) {
  return props.file ? (
    <ImportText
      {...props}
      file={props.file}
      key={`${props.file.name}-${props.file.lastModified}`}
    />
  ) : (
    <Compose {...props} />
  );
}
