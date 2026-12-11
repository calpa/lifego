import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

// LifeGo 的 demo：靜態資產由平台直接回，/api/* 進 Worker（打模型、讀預先產好的世界線）。
// 沒有登入牆：評審要能直接打開。模型的金鑰是 Worker 的 secret。
export default defineConfig({
  accountId: "75c5e8e4977bce38b2f03154210bd1aa",
  worker: {
    name: "lifego",
    entrypoint,
    compatibilityDate: "2026-11-21",
    workersDev: true,
    assets: { notFoundHandling: "single-page-application", runWorkerFirst: ["/api/*"] },
    env: {
      // 模型的金鑰：部署時由 secrets-file 帶入；本機放 .dev.vars
      ZAI_API_KEY: bindings.secret(),
    },
    observability: { enabled: true },
  },
});
