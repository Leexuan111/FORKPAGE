/**
 * 应用级配色主题：只切换色板（CSS 变量），不改变漫画/新粗野主义风格与布局。
 * 注意与 Reader 内的「纸白 / 米黄 / 夜间」阅读背景主题（fork-reader-prefs-v1）相互独立。
 */
export type AppThemeId = "fork" | "celadon";

export const THEME_KEY = "fork-app-theme";

export const THEMES: { id: AppThemeId; label: string; accent: string }[] = [
  { id: "fork", label: "经典绯红", accent: "#ed0936" },
  { id: "celadon", label: "青瓷书灯", accent: "#0e7c86" },
];

export function loadTheme(): AppThemeId {
  try {
    const value = localStorage.getItem(THEME_KEY);
    return value === "celadon" || value === "fork" ? value : "fork";
  } catch {
    return "fork";
  }
}

/** 把主题写到 <html data-app-theme>，并同步浏览器顶栏颜色。 */
export function applyTheme(id: AppThemeId): void {
  document.documentElement.dataset.appTheme = id;
  const accent = THEMES.find((t) => t.id === id)?.accent ?? "#ed0936";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", accent);
}

/** 切换并持久化（index.html 内联脚本负责首帧前应用，避免闪烁）。 */
export function setTheme(id: AppThemeId): void {
  applyTheme(id);
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch {
    /* 隐私模式等场景忽略 */
  }
}
