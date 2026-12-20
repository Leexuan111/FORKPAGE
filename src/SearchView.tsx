import { useMemo, useState, type ReactNode } from "react";
import { FileText, Search, Workflow } from "lucide-react";
import type { Book, Step } from "./types";

/**
 * Reader 全文搜索：同时检索已导入的正文章节与已生成/预制的剧情节点。
 * 纯字符串渲染 + <mark> 高亮，不使用 dangerouslySetInnerHTML。
 */

const CHAPTER_LIMIT = 30;
const NODE_LIMIT = 50;
const RADIUS = 48;

type ChapterHit = {
  kind: "chapter";
  index: number;
  title: string;
  snippet: string;
};
type NodeHit = {
  kind: "node";
  node: Step;
  title: string;
  snippet: string;
};
type Hit = ChapterHit | NodeHit;

/** 把 text 中所有命中 query 的片段包成 <mark>，其余原样作为 React 文本。 */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const ql = q.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let key = 0;
  for (;;) {
    const idx = lower.indexOf(ql, cursor);
    if (idx < 0) {
      parts.push(text.slice(cursor));
      break;
    }
    if (idx > cursor) parts.push(text.slice(cursor, idx));
    parts.push(<mark key={key++}>{text.slice(idx, idx + ql.length)}</mark>);
    cursor = idx + ql.length;
  }
  return <>{parts}</>;
}

/** 取首个命中位置前后约 RADIUS 字的摘要。 */
function snippetAround(text: string, ql: string): string {
  const idx = text.toLowerCase().indexOf(ql);
  if (idx < 0) return text.slice(0, RADIUS * 2);
  const start = Math.max(0, idx - RADIUS);
  const end = Math.min(text.length, idx + ql.length + RADIUS);
  return `${start > 0 ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

const END_LABEL: Record<Step["end"], string> = {
  play: "进行中",
  dead: "陨落",
  clear: "通关",
};

export function SearchView({
  book,
  onOpenChapter,
  onJumpNode,
}: {
  book: Book;
  onOpenChapter: (index: number) => void;
  onJumpNode: (node: Step) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const ql = q.toLowerCase();

  const { chapterHits, nodeHits } = useMemo(() => {
    if (!ql) return { chapterHits: [] as ChapterHit[], nodeHits: [] as NodeHit[] };
    const chapters: ChapterHit[] = [];
    book.chapters.forEach((c, index) => {
      if (chapters.length >= CHAPTER_LIMIT) return;
      const inTitle = c.title.toLowerCase().includes(ql);
      const inText = c.text.toLowerCase().includes(ql);
      if (!inTitle && !inText) return;
      chapters.push({
        kind: "chapter",
        index,
        title: c.title,
        snippet: snippetAround(inTitle && !inText ? c.title : c.text, ql),
      });
    });
    const nodes: NodeHit[] = [];
    for (const node of book.nodes) {
      if (nodes.length >= NODE_LIMIT) break;
      const action = node.action ?? "";
      const scene = node.scene ?? "";
      const inScene = scene.toLowerCase().includes(ql);
      const inAction = action.toLowerCase().includes(ql);
      if (!inScene && !inAction) continue;
      nodes.push({
        kind: "node",
        node,
        title: action || "（开篇场景）",
        snippet: snippetAround(inScene || !action ? scene : action, ql),
      });
    }
    return { chapterHits: chapters, nodeHits: nodes };
  }, [book, ql]);

  const total = chapterHits.length + nodeHits.length;

  return (
    <div className="searchView">
      <div className="searchBox">
        <Search size={18} />
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          value={query}
          placeholder={`搜索 ${book.chapters.length} 章正文与 ${book.nodes.length} 个剧情节点…`}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setQuery("");
          }}
          aria-label="搜索正文与剧情"
        />
        {query && (
          <button
            type="button"
            className="ghost"
            onClick={() => setQuery("")}
            title="清空（Esc）"
          >
            清空
          </button>
        )}
      </div>

      {!q ? (
        <div className="searchHint muted">
          <p>
            输入关键词即可同时检索<b>原文章节</b>和你游玩出的<b>剧情节点</b>
            （行动与场景）。中文按子串匹配，英文不区分大小写。
          </p>
          <p>
            当前范围：{book.chapters.length} 章正文 · {book.nodes.length} 个剧情节点。
            点击章节结果跳转原文，点击节点结果可回到该分支。
          </p>
        </div>
      ) : (
        <>
          <p className="searchCount">
            {total
              ? `找到 ${chapterHits.length} 个章节、${nodeHits.length} 个节点${
                  chapterHits.length >= CHAPTER_LIMIT ||
                  nodeHits.length >= NODE_LIMIT
                    ? "（结果过多，仅显示前若干条，请加长关键词）"
                    : ""
                }`
              : "没有匹配结果，换个关键词试试"}
          </p>

          {chapterHits.map((hit) => (
            <button
              type="button"
              className="hit"
              key={`c-${hit.index}`}
              onClick={() => onOpenChapter(hit.index)}
            >
              <span className="hitIcon">
                <FileText size={16} />
              </span>
              <span className="hitBody">
                <b>
                  第 {hit.index + 1} 章 · <Highlight text={hit.title} query={q} />
                </b>
                <small className="snippet">
                  <Highlight text={hit.snippet} query={q} />
                </small>
              </span>
            </button>
          ))}

          {nodeHits.map((hit) => (
            <button
              type="button"
              className="hit"
              key={`n-${hit.node.id}`}
              onClick={() => onJumpNode(hit.node)}
            >
              <span className="hitIcon node">
                <Workflow size={16} />
              </span>
              <span className="hitBody">
                <b>
                  <Highlight text={hit.title} query={q} />
                </b>
                <small className="snippet">
                  <Highlight text={hit.snippet} query={q} />
                </small>
                <span className="hitTags">
                  <i className={`hitTag end-${hit.node.end}`}>
                    {END_LABEL[hit.node.end]}
                  </i>
                  <i className="hitTag">第 {hit.node.arc + 1} 篇</i>
                  {hit.node.baked && <i className="hitTag">预制</i>}
                </span>
              </span>
            </button>
          ))}
        </>
      )}
    </div>
  );
}
