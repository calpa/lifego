// 預先生好的世界線：模型沒回、沒有金鑰、或離線的時候，demo 還是跑得完。
// 三份都是 scripts/seed.ts 用同一組提示詞產的，這裡載入的時候再驗一次形狀。
import career from "./seed/career.json" with { type: "json" };
import startup from "./seed/startup.json" with { type: "json" };
import abroad from "./seed/abroad.json" with { type: "json" };
import { ScenarioSchema, type Scenario } from "../shared/contract";

const files: Array<{ id: string; title: string; data: object }> = [
  { id: "career", title: "この会社に残るか、外に出るか", data: career },
  { id: "startup", title: "会社を辞めて、自分の仕事をつくるか", data: startup },
  { id: "abroad", title: "暮らしを海外に移すか", data: abroad },
];

export const seeds: Scenario[] = files.map((file) => {
  const parsed = ScenarioSchema.safeParse({ ...file.data, id: `seed-${file.id}`, decisionId: file.id, decisionTitle: file.title, profile: { age: 32, occupation: "ソフトウェアエンジニア", values: "成長と、大切な人との時間" }, fallback: true });
  if (!parsed.success) throw new Error(`seed "${file.id}" does not match the contract: ${parsed.error.message}`);
  return parsed.data;
});
