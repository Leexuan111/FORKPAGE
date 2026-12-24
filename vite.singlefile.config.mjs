// 参赛交付专用：把整个应用构建为单个可直接双击打开的 HTML（无需安装 / 启动服务）。
// 用法：
//   node node_modules/vite/bin/vite.js build --config vite.singlefile.config.mjs
// 可选：
//   INLINE_TIANMING=1  把版权文本 public/novel-tianming.txt 以 base64 data URI 内联，
//                      单文件版的《请活到天明时分》「原文」标签也可离线使用（HTML 约 +3.2MB）。
//                      默认不内联：该文本在项目中被 .gitignore 刻意排除，不随公开制品传播。
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const inlineTianming = process.env.INLINE_TIANMING === "1";

// 将运行时 fetch 的内置小说地址替换为 data URI（仅 INLINE_TIANMING=1 时启用）。
const inlineTianmingTxt = {
  name: "inline-tianming-txt",
  enforce: "post",
  renderChunk(code) {
    if (!inlineTianming || !code.includes("/novel-tianming.txt")) return null;
    const txtPath = path.join(root, "public", "novel-tianming.txt");
    if (!existsSync(txtPath)) {
      this.warn?.("未找到 public/novel-tianming.txt，跳过内联");
      return null;
    }
    const b64 = readFileSync(txtPath).toString("base64");
    const dataUri = "data:text/plain;charset=utf-8;base64," + b64;
    return code.replaceAll('"/novel-tianming.txt"', JSON.stringify(dataUri));
  },
};

export default defineConfig({
  base: "./",
  plugins: [viteSingleFile(), inlineTianmingTxt],
  build: {
    outDir: "submission/.work/single-dist",
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 100000,
    rollupOptions: {
      output: {
        // 所有 React.lazy 懒加载 chunk（阅读器/编辑器/体验书/天明树）合进单文件。
        inlineDynamicImports: true,
      },
    },
  },
});
