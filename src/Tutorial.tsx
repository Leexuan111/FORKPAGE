import { useEffect } from "react";
import {
  X,
  Compass,
  MousePointerClick,
  BookMarked,
  PiggyBank,
  Share2,
  Keyboard,
  Volume2,
  Trophy,
  Workflow,
  FileUp,
  Feather,
  ShieldCheck,
  Download,
  History,
} from "lucide-react";

/** 首次进入自动弹窗的已读标记；升级教程内容时递增版本号可再展示一次。 */
export const TUTORIAL_SEEN_KEY = "fork-tutorial-seen-v1";

const NAV = [
  { id: "start", label: "开始方式", icon: Compass },
  { id: "play", label: "剧情操作", icon: MousePointerClick },
  { id: "collect", label: "图鉴与阅读", icon: Trophy },
  { id: "save-api", label: "省额度", icon: PiggyBank },
  { id: "backup", label: "备份与书架", icon: Share2 },
];

function scrollToId(id: string) {
  document
    .getElementById(`tu-${id}`)
    ?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function H2({ icon: Icon, children }: { icon: typeof Compass; children: string }) {
  return (
    <h2 className="tuH2">
      <Icon size={20} />
      {children}
    </h2>
  );
}

function Item({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Compass;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="tuItem">
      <span className="tuIcon">
        <Icon size={17} />
      </span>
      <div>
        <b>{title}</b>
        <p>{children}</p>
      </div>
    </div>
  );
}

export default function Tutorial({ onClose }: { onClose: () => void }) {
  // Esc 关闭；弹窗打开期间不处理背景滚动（遮罩本身固定铺满）。
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="mask tuMask">
      <section
        className="panel tutorialPanel"
        role="dialog"
        aria-modal="true"
        aria-label="使用教程"
      >
        <div className="bar between">
          <b>岔页使用教程 · 三分钟上手</b>
          <button aria-label="关闭教程" onClick={onClose}>
            <X />
          </button>
        </div>

        <div className="inside tuInside">
          <nav className="tuNav" aria-label="教程目录">
            {NAV.map((n) => (
              <button
                key={n.id}
                type="button"
                className="tuChip"
                onClick={() => scrollToId(n.id)}
              >
                <n.icon size={14} />
                {n.label}
              </button>
            ))}
          </nav>

          <section id="tu-start" className="tuSection">
            <H2 icon={Compass}>一、四种方式开始一个故事</H2>
            <div className="tuGrid">
              <Item icon={BookMarked} title="免 API 体验书（零门槛）">
                书架上的《零点回程》《灯塔以北》《山鬼借春》共 309 个预制节点，
                点开即玩，不花任何额度；《请活到天明时分》更有 148 个节点的完整预制主线。
              </Item>
              <Item icon={FileUp} title="导入自己的 TXT">
                自动识别编码与章节，先解析第一批（约 1.8 万字符）就能进入第一篇游玩，
                其余章节可随时按需续解析。
              </Item>
              <Item icon={Feather} title="AI 自由创作">
                填一个主题，模型生成 3–5 章带完整结局的原创短篇，再进入互动解析流程。
              </Item>
              <Item icon={Workflow} title="可视化剧本编辑器">
                主页点「可视化剧本」，用三栏表单搭建 1–7 篇分支树、选项跳转与数值变化，
                保存后是纯预制书，无需 API 即可游玩与收集结局。
              </Item>
            </div>
          </section>

          <section id="tu-play" className="tuSection">
            <H2 icon={MousePointerClick}>二、剧情页怎么操作</H2>
            <ul className="tuList">
              <li>
                点击正文下方的选项推进剧情，标注
                <em>【致命风险】</em>
                的选项可能直接导向陨落；右侧数值与人物状态会随选择变化。
              </li>
              <li>
                选项之外，可在底部输入框写下任意自拟行动并提交；AI 会为它单开一条
                「自定义支线」，与预制主线分开记录。
              </li>
              <li>
                <History size={15} />
                打开顶部「时间线」可跳回任意历史节点重新选择，旧路线不会被覆盖；
                死亡结局可一键回到上一节点改写。
              </li>
              <li>
                <Keyboard size={15} />
                快捷键：按 <kbd>1</kbd>–<kbd>9</kbd> 快速选择对应选项，按
                <kbd>Esc</kbd> 回退一步（正在输入框打字时不触发）。
              </li>
              <li>
                <Volume2 size={15} />
                正文右上角「朗读」使用浏览器本机语音，不产生网络请求；结局页可把结局生成为
                PNG 图片保存分享。
              </li>
            </ul>
          </section>

          <section id="tu-collect" className="tuSection">
            <H2 icon={Trophy}>三、结局图鉴与阅读偏好</H2>
            <ul className="tuList">
              <li>
                抵达陨落或通关节点会自动收录到「图鉴」标签；预制书还会显示尚未发现的锁定结局与收集进度，
                点已收集卡片可跳回结局现场。书架书卡上也会显示结局收集数。
              </li>
              <li>
                在「篇章」标签底部可调节正文字号、行距，并切换纸白 / 米黄 / 夜间三种阅读主题，
                偏好只保存在本机。
              </li>
            </ul>
          </section>

          <section id="tu-save-api" className="tuSection">
            <H2 icon={PiggyBank}>四、省 API 额度（重要）</H2>
            <div className="tuGrid">
              <Item icon={MousePointerClick} title="分支结果自动固化">
                AI 选项第一次生成后会写回父节点，自由行动文本也会缓存；回退后重选同一分支直接跳转，
                <b>零请求、不产生重复节点</b>。
              </Item>
              <Item icon={FileUp} title="懒解析，按需续批">
                导入后只解析第一批即可开玩；篇章页与通关页提供「只解析下一批」，
                不想一次花完全书额度就不用点「解析全书」。
              </Item>
              <Item icon={PiggyBank} title="经济模式 + 便宜模型">
                API 设置中可开启经济模式（压缩上下文与输出上限），并为解析 / 创作单独指定
                mini / lite / flash 类便宜模型，互动游玩仍用主模型。
              </Item>
              <Item icon={ShieldCheck} title="用量统计与每日上限">
                设置面板显示今日 / 近 7 天 / 累计 token 与请求分类，可设每日软上限，
                超额在发请求前拦截；阅读器侧栏显示本书消耗。
              </Item>
            </div>
            <p className="tuNote">
              API Key 只保存在当前页面内存中，刷新页面后需要重新粘贴；请求地址、模型与偏好设置保存在
              本机浏览器，不上传任何服务器。
            </p>
          </section>

          <section id="tu-backup" className="tuSection">
            <H2 icon={Share2}>五、存档、备份、分享与书架</H2>
            <ul className="tuList">
              <li>
                所有书籍与节点自动保存在浏览器 IndexedDB，刷新、关闭都不丢；但数据按域名 + 端口隔离，
                清理站点数据前请先备份。
              </li>
              <li>
                <Download size={15} />
                在「篇章」标签可导出整书 JSON（含分支与进度，不含 Key）；主页支持「恢复备份」选文件，
                或用「链接导入」读取允许跨域的 JSON 直链。
              </li>
              <li>
                「管理书架」模式下才显示重命名与删除按钮，支持批量删除；误删的内置默认书可在管理栏一键恢复。
              </li>
              <li>
                站点支持安装为应用并缓存静态外壳（离线可打开界面）；Service Worker
                只缓存同源静态资源，绝不会拦截模型 API 请求。
              </li>
            </ul>
          </section>

          <div className="tuFooter">
            <span>本教程仅首次进入时自动弹出，之后可随时点主页右上角「使用教程」再次查看。</span>
            <button type="button" className="red tuStart" onClick={onClose}>
              我知道了，开始探索
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
