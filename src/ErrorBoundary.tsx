import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";

type Props = { children: ReactNode };
type State = { error: Error | null };

/** 顶层错误边界：渲染异常时给出可恢复的兜底页，避免整页白屏 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // 保留诊断信息到控制台，便于排查；不采集任何密钥。
    console.error("[Forkpage] 界面渲染异常：", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="mask">
        <section className="panel" role="alert" aria-label="页面出错">
          <div className="bar between">
            <b>页面遇到一点问题</b>
          </div>
          <div className="inside stack">
            <p className="muted">
              你的书架与游玩进度保存在浏览器本地，通常没有丢失。可以尝试刷新页面恢复；
              若反复出现，可导出书架 JSON 备份后清理站点数据。
            </p>
            <pre className="errorDetail">{String(error.message || error)}</pre>
            <div className="row">
              <button className="red" onClick={() => location.reload()}>
                <RotateCcw size={16} />
                刷新页面
              </button>
            </div>
          </div>
        </section>
      </div>
    );
  }
}
