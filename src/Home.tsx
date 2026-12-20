import { useRef, useState } from "react";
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
  Check,
  ListChecks,
  Pencil,
  Trash2,
  RotateCcw,
  Trophy,
  Workflow,
  Link2,
  CircleHelp,
  Palette,
} from "lucide-react";
import type { Book } from "./types";
import { allEndingCounts } from "./endings";
import { THEMES, type AppThemeId } from "./theme";

function hash(title: string) {
  return [...title].reduce((n, c) => n + c.charCodeAt(0), 0);
}

function Cover({ b }: { b: Book }) {
  const n = hash(b.title) % 3;
  return (
    <svg viewBox="0 0 120 152" className="cover" aria-hidden="true">
      <rect width="120" height="152" fill={`var(--cover-${n + 1})`} />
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
  savedIds,
  hiddenCount,
  onDelete,
  onRename,
  onRestoreDefaults,
  createScript,
  importUrl,
  showTutorial,
  theme,
  onThemeChange,
}: {
  books: Book[];
  open: (b: Book) => void;
  settings: () => void;
  upload: () => void;
  write: () => void;
  restore: () => void;
  /** 本地 IndexedDB 中已有存档记录的书 id（只有这些允许重命名） */
  savedIds: string[];
  /** 被移除的默认书（体验书/内置书）数量，用于显示恢复入口 */
  hiddenCount: number;
  onDelete: (books: Book[]) => void;
  onRename: (b: Book) => void;
  onRestoreDefaults: () => void;
  /** 打开可视化分支剧本编辑器 */
  createScript?: () => void;
  /** 从 URL 导入 JSON 剧本 */
  importUrl?: () => void;
  /** 打开使用教程弹窗 */
  showTutorial?: () => void;
  /** 当前应用配色主题与切换回调（阅读器正文背景主题与此独立） */
  theme: AppThemeId;
  onThemeChange: (id: AppThemeId) => void;
}) {
  const shelf = useRef<HTMLDivElement>(null);
  const [manage, setManage] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const savedSet = new Set(savedIds);
  const endingCounts = allEndingCounts();
  const allPicked = books.length > 0 && picked.length === books.length;
  function togglePick(id: string) {
    setPicked((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }
  return (
    <main>
      <section className="hero">
        <header>
          <div className="row">
            <BookOpen size={30} strokeWidth={3} />
            <b>岔页</b>
            <strong>FORKPAGE</strong>
          </div>
          <div className="headActions">
            <label
              className="themePick"
              title="切换应用配色（不影响阅读器内的背景主题）"
            >
              <Palette size={16} />
              <select
                aria-label="应用配色主题"
                value={theme}
                onChange={(e) => onThemeChange(e.target.value as AppThemeId)}
              >
                {THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            {showTutorial && (
              <button
                type="button"
                className="tutorialEntry"
                onClick={showTutorial}
                title="查看使用教程"
              >
                <CircleHelp size={18} />
                使用教程
              </button>
            )}
            <button onClick={settings}>
              <Settings2 size={18} />
              API 设置
            </button>
          </div>
        </header>
        <img
          className="art"
          src={theme === "celadon" ? "/story-celadon.svg" : "/story.svg"}
          alt="书页上展开的岔路与城市"
        />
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
            {createScript && (
              <button className="scriptEntry" onClick={createScript}>
                <Workflow />
                可视化剧本
                <ArrowUpRight />
              </button>
            )}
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
            {importUrl && (
              <button onClick={importUrl} title="从链接导入 forkpage JSON 剧本">
                <Link2 size={18} />
                链接导入
              </button>
            )}
            <button onClick={restore}>
              <ArchiveRestore size={18} />
              恢复备份
            </button>
            <button
              className={manage ? "red" : ""}
              aria-pressed={manage}
              onClick={() => {
                setManage((m) => !m);
                setPicked([]);
              }}
            >
              <ListChecks size={18} />
              {manage ? "完成管理" : "管理书架"}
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
        {manage && (
          <div className="manageBar">
            <button
              className="light"
              onClick={() =>
                setPicked(allPicked ? [] : books.map((b) => b.id))
              }
            >
              <Check size={16} />
              {allPicked ? "清空选择" : "全选书架"}
            </button>
            <button
              className="red danger"
              disabled={!picked.length}
              onClick={() => {
                const list = books.filter((b) => picked.includes(b.id));
                setPicked([]);
                onDelete(list);
              }}
            >
              <Trash2 size={16} />
              删除所选{picked.length ? `（${picked.length}）` : ""}
            </button>
            <span className="muted">
              点击书籍可勾选；书卡上的铅笔可重命名、垃圾桶可单本删除；删除会一并清除本机游玩进度
            </span>
            {hiddenCount > 0 && (
              <button className="restoreBtn" onClick={onRestoreDefaults}>
                <RotateCcw size={16} />
                恢复已移除的默认书（{hiddenCount}）
              </button>
            )}
          </div>
        )}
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
            const checked = picked.includes(b.id);
            return (
              <article
                key={b.id}
                className={
                  "book" +
                  (manage ? " manageable" : "") +
                  (checked ? " picked" : "")
                }
                style={{ animationDelay: `${Math.min(i, 8) * 55}ms` }}
              >
                <button
                  className="bookMain"
                  aria-label={
                    manage ? `选择《${b.title}》` : `打开《${b.title}》`
                  }
                  onClick={() => (manage ? togglePick(b.id) : open(b))}
                >
                  <Cover b={b} />
                  <div className="bookInfo">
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
                    {endingCounts[b.id] ? (
                      <span className="bookEndings">
                        <Trophy size={12} />
                        已收集 {endingCounts[b.id]} 个结局
                      </span>
                    ) : null}
                  </div>
                </button>
                {manage && (
                  <span className={"pickBox" + (checked ? " on" : "")} aria-hidden="true">
                    {checked && <Check size={15} strokeWidth={3.5} />}
                  </span>
                )}
                <div className="bookTools">
                  {savedSet.has(b.id) && (
                    <button
                      className="iconBtn"
                      title={`重命名《${b.title}》`}
                      aria-label={`重命名《${b.title}》`}
                      onClick={() => onRename(b)}
                    >
                      <Pencil size={15} />
                    </button>
                  )}
                  <button
                    className="iconBtn danger"
                    title={`删除《${b.title}》`}
                    aria-label={`删除《${b.title}》`}
                    onClick={() => {
                      setPicked((prev) => prev.filter((x) => x !== b.id));
                      onDelete([b]);
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            );
          })}
          {!manage && (
            <button className="new" onClick={upload}>
              <Plus />
              添加小说
            </button>
          )}
        </div>
      </section>
      <footer className="siteFoot">
        <p className="footClaim">
          本站所有故事内容（含内置体验书与导入文本）版权均属于<b>原作者</b>
          ，本站仅提供个人学习与互动阅读，不提供原文下载、不用于任何商业用途；如认为内容侵犯了您的权益，请联系我们，核实后
          <b className="footDel">必删</b>。
        </p>
        <p className="footMeta">
          <span>© {new Date().getFullYear()} 岔页 FORKPAGE</span>
          <span className="footDot">·</span>
          <span>存档仅保存在本机浏览器</span>
          <span className="footDot">·</span>
          <a
            href="https://github.com/Leexuan111/FORKPAGE"
            target="_blank"
            rel="noreferrer"
          >
            GitHub 仓库
          </a>
        </p>
      </footer>
    </main>
  );
}
