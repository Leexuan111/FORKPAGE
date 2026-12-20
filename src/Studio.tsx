import { useEffect, useRef, useState } from "react";
import { Feather, FileText, Wand2 } from "lucide-react";
import { create } from "./ai";
import { detect, encodings, parseChapters } from "./parse";
import type { Book, Chapter, Config, Plan, Run, Save } from "./types";
import { nextCoverIndex } from "./cover";

type Props = {
  file?: File;
  config: Config;
  run: Run;
  save: Save;
  settings: () => void;
};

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
    cover: nextCoverIndex(),
    updated: Date.now(),
    prepared: 0,
    nodes: [],
  };
}

function ImportText({ file, config, run, save, settings }: Props & { file: File }) {
  const [title, setTitle] = useState(file.name.replace(/\.txt$/i, ""));
  const [encoding, setEncoding] = useState("");
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [index, setIndex] = useState(0);
  const [plan, setPlan] = useState(localPlan);
  const [cut, setCut] = useState(0);
  const bytes = useRef<Uint8Array | null>(null);
  const runner = useRef(run);
  runner.current = run;

  function decode(data: Uint8Array, codec: string) {
    setEncoding(codec);
    setChapters(parseChapters(new TextDecoder(codec).decode(data)));
    setIndex(0);
    setCut(0);
    setPlan(localPlan());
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

  const preview = chapter ? chapter.text.slice(0, 260) : "";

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
        <div className="writing">
          <div className="writingHead">
            {encoding ? "没有读到正文，请检查文件或切换编码。" : "正在读取本地文件…"}
          </div>
          {!encoding && (
            <>
              <div className="skeleton" style={{ width: "82%" }} />
              <div className="skeleton" style={{ width: "94%" }} />
              <div className="skeleton" style={{ width: "66%" }} />
            </>
          )}
        </div>
      ) : (
        <>
          <div className="importStat">
            <FileText size={18} />
            <b>{chapters.length} 章</b>
            <span>约 {size.toLocaleString()} 字符</span>
            <span className="muted">
              本地解析，先把正文核对清楚，再决定怎么分篇
            </span>
          </div>
          <label>
            本地目录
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
          <div className="chapterPreview">
            <article>{preview}</article>
            {chapter.text.length > 260 && <span className="muted">…</span>}
          </div>
          <details>
            <summary>展开本章全文，可选中光标处分章</summary>
            <textarea
              key={`${encoding}-${index}`}
              aria-label="章节原文"
              rows={9}
              readOnly
              value={chapter.text}
              onSelect={(e) => setCut(e.currentTarget.selectionStart)}
            />
          </details>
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
          </div>
          <small>
            入架后可以逐批解析：AI 先读完开头几章，生成人物、属性与第一篇，
            你立刻就能开始游玩，剩下的章节会在后台继续处理。
            {config.key
              ? ` 当前模型：${config.model || "未填写"}。`
              : " 需要先在设置里填写自己的 API。"}
          </small>
          <details open={arcs.length > 1}>
            <summary>手动调整篇章 · {arcs.length} 篇</summary>
            <div className="stack" style={{ marginTop: 12 }}>
              {arcs.map((a, i) => {
                const end = arcs[i + 1]?.start ?? chapters.length;
                const min = i ? arcs[i - 1].start + 1 : 0;
                return (
                  <div key={i} className="arcEdit">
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
                          onClick={() =>
                            revise(arcs.filter((_, j) => i !== j))
                          }
                        >
                          并入上篇
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </details>
          <div className="row">
            <button className="light" onClick={settings}>
              模型设置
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
              入架并开始解析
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
      <div className="composeHint">
        <Feather size={20} />
        <div>
          <b>从一句话开始</b>
          <p>选一个方向，或直接写下想看的桥段。AI 会先写出完整短篇，再交给互动系统。</p>
        </div>
      </div>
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
        章；完成后入架，可继续分批解析成可玩篇章。
      </small>
      <div className="row">
        <button className="red" onClick={generate}>
          <Wand2 size={16} />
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
