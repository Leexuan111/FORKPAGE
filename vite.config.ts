import { defineConfig } from "vite";

// 纯前端应用：仅做构建分包与 chunk 体积阈值调整。
// 不引入 PWA 插件，离线外壳由 public/sw.js + manifest.webmanifest 手写提供。
export default defineConfig({
  build: {
    chunkSizeWarningLimit: 1300,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom"],
          data: ["dexie", "zod"],
          icons: ["lucide-react"],
        },
      },
    },
  },
});
