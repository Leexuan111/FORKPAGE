import { useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  Clapperboard,
  Compass,
  Crown,
  Download,
  Flag,
  Footprints,
  Gem,
  Library,
  Skull,
  Sparkles,
  Sunrise,
  Trophy,
  X,
  type LucideIcon,
} from "lucide-react";
import type { Book } from "./types";
import { table } from "./db";
import { getAllEndings, type EndingRecord } from "./endings";
import {
  deriveAchievements,
  type AchievementStats,
  type Badge,
  type BadgeId,
} from "./achievements";

// 成就徽章 + 阅读报告弹窗。
// 数据全部来自本机：localStorage 结局/剧场标记、Dexie books 表、内置剧本静态树统计；
// 不发起任何网络请求，不修改书架数据。

const THEATER_USED_KEY = "fork-theater-used";

const BADGE_ICONS: Record<BadgeId, LucideIcon> = {
  "first-step": Footprints,
  "first-ending": Flag,
  "first-death": Skull,
  "first-clear": Sunrise,
  explorer: Compass,
  collector: Gem,
  bibliophile: Library,
  theater: Clapperboard,
  "all-endings": Crown,
};

function readTheaterUsed(): boolean {
  try {
    return localStorage.getItem(THEATER_USED_KEY) === "1";
  } catch {
    return false;
  }
}

function formatDate(at: number): string {
  return new Date(at).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

/* ----------------------------- Canvas 报告卡 ----------------------------- */

const REPORT_W = 900;
const REPORT_H = 1200;
const CANVAS_FONT = `"Microsoft YaHei","PingFang SC",sans-serif`;

type ReportData = {
  stats: AchievementStats;
  badges: Badge[];
  demoTotal: number;
  tianmingTotal: number;
};

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function wrapChars(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const ch of text) {
    if (line && ctx.measureText(line + ch).width > maxWidth) {
      lines.push(line);
      line = ch;
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** 绘制 900x1200 红黑漫画风阅读报告卡（视觉语言对齐 Reader.downloadShareCard）。 */
function drawReportCanvas(canvas: HTMLCanvasElement, data: ReportData) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { stats: s, badges } = data;

  // 背景：绯红 → 墨黑纵向渐变 + 半调网点。
  const bg = ctx.createLinearGradient(0, 0, 0, REPORT_H);
  bg.addColorStop(0, "#43101b");
  bg.addColorStop(0.55, "#240d15");
  bg.addColorStop(1, "#120b10");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, REPORT_W, REPORT_H);
  ctx.fillStyle = "rgba(255,255,255,0.028)";
  for (let y = 14; y < REPORT_H; y += 26) {
    for (let x = 14; x < REPORT_W; x += 26) {
      ctx.fillRect(x, y, 1.6, 1.6);
    }
  }
  // 顶部 / 底部品牌红条。
  ctx.fillStyle = "#ed0936";
  ctx.fillRect(0, 0, REPORT_W, 14);
  ctx.fillRect(0, REPORT_H - 14, REPORT_W, 14);

  // 品牌行。
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f7e9d8";
  ctx.font = `italic 900 34px ${CANVAS_FONT}`;
  ctx.fillText("岔页", 56, 76);
  ctx.fillStyle = "rgba(247,233,216,0.6)";
  ctx.font = `italic 800 20px Arial, ${CANVAS_FONT}`;
  ctx.fillText("FORKPAGE", 134, 73);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(247,233,216,0.62)";
  ctx.font = `400 18px ${CANVAS_FONT}`;
  ctx.fillText(new Date().toLocaleDateString("zh-CN"), REPORT_W - 56, 73);

  // 主标题。
  ctx.textAlign = "center";
  ctx.fillStyle = "#f7e9d8";
  ctx.font = `900 54px ${CANVAS_FONT}`;
  ctx.fillText("我的岔路阅读报告", REPORT_W / 2, 170);
  ctx.fillStyle = "#ed0936";
  ctx.fillRect(REPORT_W / 2 - 64, 190, 128, 6);

  // 六项统计：3 列 × 2 行。
  const cells: Array<{ value: string; unit: string; label: string }> = [
    { value: String(s.bookCount), unit: "本", label: "藏书" },
    { value: s.visitedNodes.toLocaleString("zh-CN"), unit: "", label: "累计访问节点" },
    {
      value: String(s.endingCount),
      unit: s.endingTotal ? `/ ${s.endingTotal}` : "/ —",
      label: "已收集结局",
    },
    { value: String(s.deadCount), unit: "", label: "陨落结局" },
    { value: String(s.clearCount), unit: "", label: "通关结局" },
    { value: String(s.unlockedCount), unit: "/ 9", label: "成就徽章" },
  ];
  const cellW = 260;
  const cellH = 108;
  const cellGapX = 15;
  const cellGapY = 14;
  const gridX0 = (REPORT_W - (cellW * 3 + cellGapX * 2)) / 2;
  const statY0 = 228;
  cells.forEach((c, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = gridX0 + col * (cellW + cellGapX);
    const y = statY0 + row * (cellH + cellGapY);
    roundRectPath(ctx, x, y, cellW, cellH, 12);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(240,201,135,0.32)";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.font = `900 38px ${CANVAS_FONT}`;
    const vw = ctx.measureText(c.value).width;
    ctx.font = `700 20px ${CANVAS_FONT}`;
    const uw = c.unit ? ctx.measureText(c.unit).width : 0;
    const totalW = vw + (c.unit ? 8 + uw : 0);
    let tx = x + cellW / 2 - totalW / 2;
    ctx.fillStyle = "#ff5573";
    ctx.font = `900 38px ${CANVAS_FONT}`;
    ctx.fillText(c.value, tx, y + 54);
    if (c.unit) {
      tx += vw + 8;
      ctx.fillStyle = "rgba(247,233,216,0.72)";
      ctx.font = `700 20px ${CANVAS_FONT}`;
      ctx.fillText(c.unit, tx, y + 51);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(247,233,216,0.72)";
    ctx.font = `400 17px ${CANVAS_FONT}`;
    ctx.fillText(c.label, x + cellW / 2, y + 88);
  });

  // 徽章墙标题。
  ctx.textAlign = "left";
  ctx.fillStyle = "#f7e9d8";
  ctx.font = `900 26px ${CANVAS_FONT}`;
  ctx.fillText("徽章墙 · 九枚命运印记", 50, 502);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(247,233,216,0.55)";
  ctx.font = `400 15px ${CANVAS_FONT}`;
  ctx.fillText(
    `结局分母 ${s.endingTotal} = 三本体验剧本 ${data.demoTotal} + 天明预制树 ${data.tianmingTotal}`,
    REPORT_W - 50,
    502,
  );

  // 9 枚徽章：3 × 3 网格。
  const badgeW = 260;
  const badgeH = 162;
  const badgeGapX = 15;
  const badgeGapY = 14;
  const badgeY0 = 520;
  badges.forEach((b, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = gridX0 + col * (badgeW + badgeGapX);
    const y = badgeY0 + row * (badgeH + badgeGapY);

    roundRectPath(ctx, x, y, badgeW, badgeH, 12);
    ctx.fillStyle = b.unlocked ? "rgba(237,9,54,0.16)" : "rgba(255,255,255,0.045)";
    ctx.fill();
    ctx.lineWidth = b.unlocked ? 2 : 1.5;
    ctx.strokeStyle = b.unlocked ? "#ed0936" : "rgba(255,255,255,0.16)";
    ctx.stroke();

    // 汉字印章。
    const ss = 48;
    const sx = x + 18;
    const sy = y + 18;
    roundRectPath(ctx, sx, sy, ss, ss, 10);
    ctx.fillStyle = b.unlocked ? "#ed0936" : "rgba(255,255,255,0.14)";
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = b.unlocked ? "#fff7ee" : "rgba(255,255,255,0.6)";
    ctx.font = `900 28px ${CANVAS_FONT}`;
    ctx.fillText(b.seal, sx + ss / 2, sy + ss / 2 + 2);
    ctx.textBaseline = "alphabetic";

    // 名称 + 状态：先量状态宽度，名称在剩余空间内自动降字号，避免长名称相撞。
    const statusText = b.unlocked ? "已解锁" : "未解锁";
    ctx.textAlign = "right";
    ctx.font = `700 14px ${CANVAS_FONT}`;
    const statusW = ctx.measureText(statusText).width;
    ctx.fillStyle = b.unlocked ? "#ff8aa0" : "rgba(255,255,255,0.4)";
    ctx.fillText(statusText, x + badgeW - 16, y + 41);
    const nameMaxW = badgeW - 80 - 16 - statusW - 12;
    let nameSize = 25;
    ctx.textAlign = "left";
    ctx.fillStyle = b.unlocked ? "#f7e9d8" : "rgba(247,233,216,0.55)";
    while (nameSize > 17) {
      ctx.font = `900 ${nameSize}px ${CANVAS_FONT}`;
      if (ctx.measureText(b.name).width <= nameMaxW) break;
      nameSize -= 1;
    }
    ctx.fillText(b.name, x + 80, y + 45);

    // 条件文案（最多两行）。
    ctx.textAlign = "left";
    ctx.fillStyle = b.unlocked
      ? "rgba(247,233,216,0.72)"
      : "rgba(247,233,216,0.42)";
    ctx.font = `400 16px ${CANVAS_FONT}`;
    const descLines = wrapChars(ctx, b.desc, badgeW - 36).slice(0, 2);
    descLines.forEach((ln, li) => {
      ctx.fillText(ln, x + 18, y + 92 + li * 22);
    });

    // 解锁时间或锁定提示。
    ctx.font = `400 13px ${CANVAS_FONT}`;
    ctx.fillStyle = "rgba(247,233,216,0.45)";
    if (b.unlocked && b.at) {
      ctx.fillText(`达成于 ${formatDate(b.at)}`, x + 18, y + badgeH - 16);
    } else if (b.unlocked) {
      ctx.fillText("已达成", x + 18, y + badgeH - 16);
    } else {
      ctx.fillText("继续探索即可点亮", x + 18, y + badgeH - 16);
    }
  });

  // 口径脚注（两行）。
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(247,233,216,0.5)";
  ctx.font = `400 14px ${CANVAS_FONT}`;
  ctx.fillText(
    "统计口径：藏书取书架展示数量；累计访问节点取 IndexedDB 各书节点 id 跨书去重（无 history/visited 字段，烘焙树首次保存会整体计入）",
    REPORT_W / 2,
    1066,
  );
  ctx.fillText(
    `结局记录来自本机图鉴 localStorage；可统计分母含三本内置体验剧本 ${data.demoTotal} 个与《请活到天明时分》预制树 ${data.tianmingTotal} 个`,
    REPORT_W / 2,
    1088,
  );

  // 底部 Slogan。
  ctx.fillStyle = "#f0c987";
  ctx.font = `900 28px ${CANVAS_FONT}`;
  ctx.fillText("每个选择都有回声 · forkpage", REPORT_W / 2, 1142);
}

/* -------------------------------- 弹窗组件 -------------------------------- */

export function Achievements({
  open,
  onClose,
  shelfBooks,
}: {
  open: boolean;
  onClose: () => void;
  shelfBooks: Book[];
}) {
  const [records, setRecords] = useState<EndingRecord[]>([]);
  const [storedBooks, setStoredBooks] = useState<Book[]>([]);
  const [theaterUsed, setTheaterUsed] = useState(false);
  const [endingTotal, setEndingTotal] = useState(0);
  const [demoTotal, setDemoTotal] = useState(0);
  const [tianmingTotal, setTianmingTotal] = useState(0);
  const [generated, setGenerated] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // 每次打开：读取本机结局/剧场标记与 Dexie 进度，并异步加载内置剧本结局分母。
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setRecords(getAllEndings());
    setTheaterUsed(readTheaterUsed());
    setGenerated(false);
    void table.toArray().then((books) => {
      if (alive) setStoredBooks(books);
    });
    // 大体量剧本数据保持按需异步 chunk，不进入主页首包。
    void (async () => {
      try {
        const [demoMod, tmMod] = await Promise.all([
          import("./demo"),
          import("./tianming"),
        ]);
        if (!alive) return;
        const demo = demoMod.countDemoEndings();
        const tm = tmMod.tianmingTree.filter(
          (n) => n.end === "dead" || n.end === "clear",
        ).length;
        setDemoTotal(demo);
        setTianmingTotal(tm);
        setEndingTotal(demo + tm);
      } catch {
        // 统计模块不可用时分母保持 0，相关徽章保持锁定，不影响其余功能。
      }
    })();
    return () => {
      alive = false;
    };
  }, [open]);

  // Esc 关闭。
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const { stats, badges } = useMemo(
    () =>
      deriveAchievements({
        storedBooks,
        shelfCount: shelfBooks.length,
        records,
        theaterUsed,
        endingTotal,
      }),
    [storedBooks, shelfBooks.length, records, theaterUsed, endingTotal],
  );

  const endingPct = stats.endingTotal
    ? Math.min(100, Math.round((stats.endingCount / stats.endingTotal) * 100))
    : 0;

  // 点击生成 → 挂载 canvas → effect 内绘制。
  useEffect(() => {
    if (generated && canvasRef.current) {
      drawReportCanvas(canvasRef.current, {
        stats,
        badges,
        demoTotal,
        tianmingTotal,
      });
    }
  }, [generated, stats, badges, demoTotal, tianmingTotal]);

  function handleDownload() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement("a");
    a.download = "forkpage-report.png";
    a.href = canvas.toDataURL("image/png");
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  if (!open) return null;

  return (
    <div
      className="mask achMask"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="panel achPanel"
        role="dialog"
        aria-modal="true"
        aria-label="成就报告"
      >
        <div className="bar between achBar">
          <b className="achBarTitle">
            <Trophy size={19} />
            成就报告 · 岔路履历
          </b>
          <button
            type="button"
            aria-label="关闭成就报告"
            data-testid="achievements-close"
            onClick={onClose}
          >
            <X />
          </button>
        </div>

        <div className="inside achInside">
          {/* 顶部六项统计 */}
          <div className="achStats">
            <div className="achStat">
              <b>{stats.bookCount}</b>
              <span>藏书（本）</span>
            </div>
            <div className="achStat">
              <b>{stats.visitedNodes}</b>
              <span>累计访问节点</span>
            </div>
            <div className="achStat achStatEndings">
              <b>
                {stats.endingCount}
                <i> / {stats.endingTotal || "—"}</i>
              </b>
              <span>已收集结局</span>
              <div className="achMeter" aria-label="结局收集进度">
                <i style={{ width: `${endingPct}%` }} />
              </div>
            </div>
            <div className="achStat isDead">
              <b>{stats.deadCount}</b>
              <span>陨落</span>
            </div>
            <div className="achStat isClear">
              <b>{stats.clearCount}</b>
              <span>通关</span>
            </div>
            <div className="achStat">
              <b>
                {stats.unlockedCount}
                <i> / {stats.badgeTotal}</i>
              </b>
              <span>成就解锁</span>
            </div>
          </div>

          <p className="achCaliber">
            结局分母 {stats.endingTotal || "—"} 个：三本内置体验剧本{" "}
            {demoTotal} 个（《零点回程》《灯塔以北》《山鬼借春》）+
            《请活到天明时分》预制主线 {tianmingTotal} 个；访问节点按 Dexie
            存档节点 id 跨书去重，本机无 history/visited 字段，烘焙树首次保存会整体计入。
          </p>

          {/* 徽章墙 */}
          <h3 className="achWallTitle">
            <Award size={18} />
            徽章墙
            <small>
              {stats.unlockedCount}/{stats.badgeTotal} 已点亮
            </small>
          </h3>
          <div className="achGrid">
            {badges.map((badge) => {
              const Icon = BADGE_ICONS[badge.id];
              return (
                <div
                  key={badge.id}
                  className={"achBadge" + (badge.unlocked ? " on" : "")}
                  data-badge={badge.id}
                  data-unlocked={badge.unlocked ? "1" : "0"}
                >
                  <span className="achBadgeIcon">
                    <Icon size={24} />
                  </span>
                  <div className="achBadgeText">
                    <b>{badge.name}</b>
                    <small>{badge.desc}</small>
                    {badge.unlocked ? (
                      badge.at ? (
                        <em>达成于 {formatDate(badge.at)}</em>
                      ) : (
                        <em>已达成</em>
                      )
                    ) : (
                      <em className="achLockedTip">未解锁</em>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* 报告卡操作 */}
          <div className="achActions">
            <button
              type="button"
              className="red"
              data-testid="report-generate"
              onClick={() => setGenerated(true)}
            >
              <Sparkles size={17} />
              {generated ? "重新生成阅读报告卡" : "生成阅读报告卡"}
            </button>
            <button
              type="button"
              className="light"
              data-testid="report-download"
              disabled={!generated}
              onClick={handleDownload}
            >
              <Download size={16} />
              下载 PNG
            </button>
          </div>

          {generated && (
            <div className="reportPreview">
              <canvas
                ref={canvasRef}
                width={REPORT_W}
                height={REPORT_H}
                data-testid="report-canvas"
                className="reportCanvas"
                aria-label="我的岔路阅读报告卡预览"
              />
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
