import { useRef } from "react";
import {
  BookOpen,
  Settings2,
  FilePlus2,
  Feather,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Bookmark,
  ArchiveRestore,
  Plus,
} from "lucide-react";
import type { Book } from "./types";

function hash(title: string) {
  return [...title].reduce((n, c) => n + c.charCodeAt(0), 0);
}

function Cover({ b }: { b: Book }) {
  const n = hash(b.title) % 3;
  return (
    <svg viewBox="0 0 120 152" className="cover" aria-hidden="true">
      <rect width="120" height="152" fill={["#be2032", "#247c99", "#467566"][n]} />
      <circle cx="68" cy="61" r="39" fill="#ffebc5" />
      <g fill="#13141b">
        {n === 0 ? (
          <>
            <path d="M0 40h10v20h5V28h8v45h8V58h7v30h41V65h12V37h11v18h18v97H0Z" />
            <path fill="#ead4ae" d="M49 105h22l39 47H5Z" />
            <path d="M42 110V75q18-10 36 0v35z" />
            <path fill="#fcd994" d="M47 79h26v12H47zm0 20h5v4h-5zm21 0h5v4h-5z" />
            <path d="M58 110h4l22 42H32Z" />
          </>
        ) : n === 1 ? (
          <>
            <path fill="#ffefbe" d="M72 55L0 39V10Z" />
            <path d="M57 115l7-57h13l6 57zM60 58V44l10-9 11 9v14Z" />
            <path fill="#ffdf76" d="M64 46h13v9H64Z" />
            <path d="M0 133l42-22 5-11 38-9 35 25v36H0Z" />
            <path stroke="white" d="M0 110h28m-21 6h19m68 12h26m-16 5h16" />
          </>
        ) : (
          <>
            <path
              d="M0 125l30-54 15 18 23-38 28 41 24-19v79H0"
              opacity=".55"
            />
            <path d="M0 90l64 39 56-46v69H0Z M42 87h44v5H42zm5 9h34v3H47zm5-7h4v33h-4zm20 0h4v33h-4z" />
            <path stroke="#151719" strokeWidth="4" d="M0 60L30 32l50-16M25 36L24 0" />
            {Array.from({ length: 26 }, (_, i) => (
              <circle
                key={i}
                cx={(i * 19) % 88}
                cy={(i * 29) % 40}
                r={(i % 6) + 1}
                fill="#ecadb0"
              />
            ))}
          </>
        )}
      </g>
      <path stroke="#fff6" fill="none" d="M6 6h108v140H6z" />
    </svg>
  );
}

export function Home({
  books,
  open,
  settings,
  upload,
  write,
  restore,
}: {
  books: Book[];
  open: (b: Book) => void;
  settings: () => void;
  upload: () => void;
  write: () => void;
  restore: () => void;
}) {
  const shelf = useRef<HTMLDivElement>(null);
  return (
    <main>
      <section className="hero">
        <header>
          <div className="row">
            <BookOpen size={30} strokeWidth={3} />
            <b>岔页</b>
            <strong>FORKPAGE</strong>
          </div>
          <button onClick={settings}>
            <Settings2 size={18} />
            API 设置
          </button>
        </header>
        <img className="art" src="/story.svg" alt="书页上展开的岔路与城市" />
        <div className="intro">
          <div className="tag">
            <em>INTERACTIVE FICTION</em> <span> / AI 互动小说</span>
          </div>
          <h1>
            岔<span>页</span>
            <small>!!</small>
          </h1>
          <h2>
            翻开故事，<i>改写命运。</i>
          </h2>
          <p>
            导入一本小说，或从零开始创作。
            <br />
            成为故事中的角色，让每一次选择写出不同的结局。
          </p>
          <div className="actions">
            <button className="red" onClick={upload}>
              <FilePlus2 />
              导入 TXT
              <ArrowUpRight />
            </button>
            <button onClick={write}>
              <Feather />
              自由创作
              <ArrowUpRight />
            </button>
          </div>
        </div>
      </section>
      <section className="library">
        <div className="between">
          <div className="row">
            <Bookmark fill="currentColor" className="accent" />
            <h2>我的书架</h2>
            <strong>BOOKSHELF</strong>
          </div>
          <div className="row">
            <button onClick={restore}>
              <ArchiveRestore size={18} />
              恢复备份
            </button>
            {[-1, 1].map((d) => (
              <button
                className="square"
                key={d}
                aria-label={d < 0 ? "向左" : "向右"}
                onClick={() =>
                  shelf.current?.scrollBy({
                    left: d * 324,
                    behavior: "smooth",
                  })
                }
              >
                {d < 0 ? <ChevronLeft /> : <ChevronRight />}
              </button>
            ))}
          </div>
        </div>
        <div className="shelf" ref={shelf}>
          {books.map((b, i) => {
            const step = b.nodes.find((n) => n.id === b.current);
            const meta =
              b.source === "体验"
                ? `${b.arcs[0]?.summary ?? "体验"} / 免 API 试玩`
                : b.builtin && !b.chapters.length
                  ? b.arcs.length
                    ? "内置长篇 / 全书结构已就绪"
                    : "内置长篇 / 点击载入"
                  : `${b.source} / ${b.chapters.length} 章`;
            return (
              <button
                key={b.id}
                className="book"
                style={{ animationDelay: `${Math.min(i, 8) * 55}ms` }}
                onClick={() => open(b)}
              >
                <Cover b={b} />
                <div>
                  <small>{meta}</small>
                  <h3>{b.title}</h3>
                  <span>
                    {step
                      ? `第 ${step.arc + 1} 篇 · ${step.role}`
                      : b.builtin && !b.chapters.length
                        ? "长篇 · 点击载入正文"
                        : b.arcs.length
                          ? `共 ${b.arcs.length} 篇`
                          : "待解析 · 分批生成"}
                  </span>
                  <b>{step ? "继续游玩" : "打开故事"}　↗</b>
                </div>
              </button>
            );
          })}
          <button className="new" onClick={upload}>
            <Plus />
            添加小说
          </button>
        </div>
      </section>
    </main>
  );
}
