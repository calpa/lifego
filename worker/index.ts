// LifeGo 的 Worker：/api/scenarios 跟 /api/future-self 打模型，其他路徑交給靜態頁。
// 沒有模型金鑰、或模型沒在時間內回來：世界線退回預先生好的那一份，demo 不會開天窗。
import { Hono } from "hono";
import { FutureSelfReplySchema, FutureSelfRequestSchema, ScenarioRequestSchema, type Scenario } from "../shared/contract";
import { generateScenario } from "../shared/generate";
import { futureSelfMessages } from "../shared/prompts";
import { chat, parseJsonObject } from "./llm";
import { seeds } from "./seeds";

export interface Env {
  ZAI_API_KEY?: string;
  ASSETS?: Fetcher;
}

const app = new Hono<{ Bindings: Env }>();

/** 三通同時打，每一通最長等多久 */
const SCENARIO_TIMEOUT_MS = 42_000;
const CHAT_TIMEOUT_MS = 20_000;

app.post("/api/scenarios", async (c) => {
  const parsed = ScenarioRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_request" }, 400);
  const request = parsed.data;
  if (c.env.ZAI_API_KEY) {
    const live = await generateScenario(request, (messages, signal, maxTokens, temperature) => chat(c.env.ZAI_API_KEY!, messages, signal, maxTokens, temperature), parseJsonObject, SCENARIO_TIMEOUT_MS);
    if (live) {
      return c.json({ ...live, id: crypto.randomUUID(), decisionId: request.decisionId, decisionTitle: request.decisionTitle, profile: request.profile, fallback: false } satisfies Scenario);
    }
  }
  // 模型沒回：首頁那三個決定有預先產好的可以退；自己寫的決定沒有，老實說畫不出來
  const fallback = seeds.find((seed) => seed.decisionId === request.decisionId);
  if (!fallback) return c.json({ error: "model_unavailable" }, 503);
  return c.json({ ...fallback, id: crypto.randomUUID(), profile: request.profile, fallback: true } satisfies Scenario);
});

app.post("/api/future-self", async (c) => {
  const parsed = FutureSelfRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "invalid_request" }, 400);
  if (!c.env.ZAI_API_KEY) return c.json({ error: "model_unavailable" }, 503);
  try {
    const reply = await chat(c.env.ZAI_API_KEY, futureSelfMessages(parsed.data), AbortSignal.timeout(CHAT_TIMEOUT_MS), 400, 0.8);
    if (FutureSelfReplySchema.safeParse({ reply }).success) return c.json({ reply });
  } catch {
    // 往下走：回 503
  }
  return c.json({ error: "model_unavailable" }, 503);
});

app.get("/api/health", (c) => c.json({ ok: true, model: !!c.env.ZAI_API_KEY, seeds: seeds.length }));

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const response = await app.fetch(request, env, ctx);
    return response.status === 404 && env.ASSETS ? env.ASSETS.fetch(request) : response;
  },
};
