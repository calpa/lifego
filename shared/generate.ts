// 三條世界線同時打三通模型（一次寫三條要一分鐘，分開寫二十秒左右）。任何一條沒回來、或回來的不合契約，整份當沒生成。
import { RawWorldlineSchema, type ScenarioRequest, type Worldline } from "./contract";
import { SLOTS, worldlineMessages, type ChatMessage } from "./prompts";

export type Call = (messages: ChatMessage[], signal: AbortSignal, maxTokens: number, temperature: number) => Promise<string>;

export interface Generated {
  question: string;
  worldlines: Worldline[];
}

/** `parse` 由呼叫端提供：Worker 跟產種子的腳本各自把 JSON 剝出來的方式一樣，傳進來是為了不讓這裡碰模型層 */
export async function generateScenario(
  request: ScenarioRequest,
  call: Call,
  parse: (text: string) => unknown,
  timeoutMs: number,
): Promise<Generated | null> {
  const results = await Promise.all(
    SLOTS.map(async (slot, index) => {
      try {
        const raw = await call(worldlineMessages(request, slot, index === 0), AbortSignal.timeout(timeoutMs), 2400, 0.9);
        const parsed = RawWorldlineSchema.safeParse(parse(raw));
        if (parsed.success) {
          // 這一通本來就是負責這一條線：模型把編號或顏色寫錯，內容照收，編號跟顏色聽我們的
          if (parsed.data.id !== slot.id) console.warn("world line relabelled", slot.id, parsed.data.id ?? "no id");
          return { ...parsed.data, id: slot.id, color: slot.color };
        }
        // 只記哪裡不合（欄位跟原因），不記內容：要靠這個知道提示詞哪裡要收緊
        console.warn("world line rejected", slot.id, parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).slice(0, 4));
        return null;
      } catch (error) {
        console.warn("world line failed", slot.id, error instanceof Error ? error.name : "unknown");
        return null;
      }
    }),
  );
  if (results.some((result) => result === null)) return null;
  const lines = results as NonNullable<(typeof results)[number]>[];
  const question = lines.find((line) => line.question)?.question ?? `${request.decisionTitle}。あなたはどの世界線で生きたいか。`;
  return { question, worldlines: lines.map(({ question: _question, ...line }) => line) };
}
