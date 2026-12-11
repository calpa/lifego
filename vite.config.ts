import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

// cloudflare() 必須零參數；vitest 不載入 Worker 外掛，引擎測試才能在無憑證的 CI 跑。
export default defineConfig({
  plugins: process.env.VITEST ? [vue(), tailwindcss()] : [vue(), tailwindcss(), cloudflare()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@shared": fileURLToPath(new URL("./shared", import.meta.url)),
    },
  },
  test: {
    environment: "node",
  },
});
