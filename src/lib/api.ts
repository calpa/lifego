import type { FutureSelfReply, FutureSelfRequest, Scenario, ScenarioRequest } from "@shared/contract";

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return (await response.json()) as T;
}

/** 三條世界線。模型沒在時間內回來的時候，Worker 會回預先產好的那一份（fallback 是 true） */
export const generateScenario = (body: ScenarioRequest, signal?: AbortSignal): Promise<Scenario> => post("/api/scenarios", body, signal);

export const askFutureSelf = (body: FutureSelfRequest, signal?: AbortSignal): Promise<FutureSelfReply> => post("/api/future-self", body, signal);
