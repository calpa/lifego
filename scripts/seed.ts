// 產預先生好的世界線：用跟線上一模一樣的方式（三條線同時打三通），三個決定各產一份，寫進 worker/seed/。
//   ZAI_API_KEY=… npm run seed
// 已經有合格的那一份就跳過。產完要看一眼內容：這三份是模型沒回來時 demo 的底。
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DECISIONS } from "../shared/decisions";
import { generateScenario } from "../shared/generate";
import { chat, parseJsonObject } from "../worker/llm";

const key = process.env.ZAI_API_KEY;
if (!key) throw new Error("ZAI_API_KEY is not set");

const outDir = fileURLToPath(new URL("../worker/seed/", import.meta.url));
mkdirSync(outDir, { recursive: true });

for (const decision of DECISIONS) {
  // 已經有那一份就跳過：要打模型，重跑只補缺的
  const done = `${outDir}${decision.id}.json`;
  if (existsSync(done)) {
    console.log(`${decision.id}: already there`);
    continue;
  }
  const started = Date.now();
  const request = {
    decisionId: decision.id,
    decisionTitle: decision.title,
    prompt: decision.prompt,
    profile: { age: 32, occupation: "ソフトウェアエンジニア", values: "成長と、大切な人との時間" },
  };
  const generated = await generateScenario(
    request,
    (messages, signal, maxTokens, temperature) => chat(key, messages, signal, maxTokens, temperature),
    parseJsonObject,
    180_000,
  );
  if (!generated) throw new Error(`${decision.id}: the model did not return three usable world lines`);
  writeFileSync(done, `${JSON.stringify(generated, null, "\t")}\n`);
  console.log(`${decision.id}: ok in ${Math.round((Date.now() - started) / 1000)} s`);
}
