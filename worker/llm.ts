// 打模型的那一层。金鑰是 Worker 的 secret；沒有金鑰、逾時、回來的東西不能用的時候就丟錯，由呼叫端決定要不要退回預先生好的。
import type { ChatMessage } from "../shared/prompts";

const ENDPOINT = "https://api.z.ai/api/paas/v4/chat/completions";

/** thinking 關掉：demo 要的是快，不是深度思考 */
export const SCENARIO_MODEL = "glm-4.6";

export async function chat(key: string, messages: ChatMessage[], signal: AbortSignal, maxTokens: number, temperature: number): Promise<string> {
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: SCENARIO_MODEL, messages, max_tokens: maxTokens, temperature, thinking: { type: "disabled" }, stream: false }),
    signal,
  });
  if (!response.ok) throw new Error(`model http ${response.status}`);
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("model returned no content");
  return content;
}

/** 模型有時候把 JSON 包在程式碼框裡：外面那一層剝掉再解析 */
export function parseJsonObject(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(trimmed);
}
