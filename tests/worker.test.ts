import { afterEach, describe, expect, it, vi } from "vitest";
import { DECISIONS } from "../shared/decisions";
import worker, { type Env } from "../worker/index";

const body = {
  decisionId: DECISIONS[0]!.id,
  decisionTitle: DECISIONS[0]!.title,
  prompt: DECISIONS[0]!.prompt,
  profile: { age: 32, occupation: "会社員", values: "成長" },
};

function call(path: string, payload: unknown, env: Env): Promise<Response> {
  const request = new Request(`https://lifego.example${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  return worker.fetch(request, env, {} as ExecutionContext);
}

afterEach(() => vi.unstubAllGlobals());

/** 沒有金鑰呼叫一次，拿預先生好的世界線來用 */
async function seedWorldlines(): Promise<Array<Record<string, unknown>>> {
  const scenario = (await (await call("/api/scenarios", body, {})).json()) as { worldlines: Array<Record<string, unknown>> };
  return scenario.worldlines;
}

describe("世界線", () => {
  it("沒有金鑰：回預先生好的那一份，同一個決定的", async () => {
    const response = await call("/api/scenarios", body, {});
    expect(response.status).toBe(200);
    const scenario = (await response.json()) as { decisionId: string; fallback: boolean; worldlines: unknown[] };
    expect(scenario.decisionId).toBe(DECISIONS[0]!.id);
    expect(scenario.fallback).toBe(true);
    expect(scenario.worldlines).toHaveLength(3);
  });

  it("三通同時打：每一通回一條合契約的線，就用模型的，不說是預先產的", async () => {
    const seeds = await seedWorldlines();
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const line = seeds[calls]!;
        calls += 1;
        return new Response(JSON.stringify({ choices: [{ message: { content: `\`\`\`json\n${JSON.stringify({ ...line, question: calls === 1 ? "どの人生を生きたい？" : undefined })}\n\`\`\`` } }] }), { status: 200 });
      }),
    );
    const response = await call("/api/scenarios", body, { ZAI_API_KEY: "test-key" });
    const scenario = (await response.json()) as { fallback: boolean; decisionTitle: string; question: string; worldlines: Array<{ id: string }> };
    expect(calls).toBe(3);
    expect(scenario.fallback).toBe(false);
    expect(scenario.decisionTitle).toBe(DECISIONS[0]!.title);
    expect(scenario.question).toBe("どの人生を生きたい？");
    expect(scenario.worldlines.map((worldline) => worldline.id)).toEqual(["a", "b", "c"]);
    expect("question" in scenario.worldlines[0]!).toBe(false);
  });

  it("三通裡有一通回了一堆不能用的東西：整份退回預先生好的，不讓 demo 開天窗", async () => {
    const seeds = await seedWorldlines();
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        const content = calls === 2 ? " sorry, here is a story " : JSON.stringify(seeds[calls === 1 ? 0 : 2]);
        return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
      }),
    );
    const response = await call("/api/scenarios", body, { ZAI_API_KEY: "test-key" });
    const scenario = (await response.json()) as { fallback: boolean; worldlines: unknown[] };
    expect(scenario.fallback).toBe(true);
    expect(scenario.worldlines).toHaveLength(3);
  });

  it("模型把某一通的編號跟顏色寫錯：內容照收，編號跟顏色聽我們的，不整份退回", async () => {
    const seeds = await seedWorldlines();
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const line = { ...(seeds[calls] as Record<string, unknown>) };
        calls += 1;
        // 第二通（b）回了一條寫著 a、顏色也亂寫的線
        if (calls === 2) Object.assign(line, { id: "a", color: "#123456" });
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(line) } }] }), { status: 200 });
      }),
    );
    const response = await call("/api/scenarios", body, { ZAI_API_KEY: "test-key" });
    const scenario = (await response.json()) as { fallback: boolean; worldlines: Array<{ id: string; color: string; name: string }> };
    expect(scenario.fallback).toBe(false);
    expect(scenario.worldlines.map((worldline) => [worldline.id, worldline.color])).toEqual([
      ["a", "#2a8cff"],
      ["b", "#e8a83c"],
      ["c", "#ff5c7a"],
    ]);
    expect(scenario.worldlines[1]!.name).toBe((seeds[1] as { name: string }).name);
  });

  it("自己寫的決定沒有預先生好的：模型沒回就老實說畫不出來（503），不拿別的決定冒充", async () => {
    const own = { ...body, decisionId: "custom", decisionTitle: "このまま東京にいるか、地元に戻るか" };
    expect((await call("/api/scenarios", own, {})).status).toBe(503);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    expect((await call("/api/scenarios", own, { ZAI_API_KEY: "test-key" })).status).toBe(503);
  });

  it("請求本身不合法就回 400", async () => {
    expect((await call("/api/scenarios", { decisionId: "x" }, {})).status).toBe(400);
  });
});

describe("未來の自分", () => {
  const payload = {
    year: 10,
    decisionTitle: DECISIONS[0]!.title,
    history: [{ role: "user", text: "いま、幸せ？" }],
  };

  it("沒有金鑰就老實說模型不在：503", async () => {
    const worldline = (await seedWorldlines())[0];
    const response = await call("/api/future-self", { ...payload, worldline }, {});
    expect(response.status).toBe(503);
  });

  it("對話一定要有內容：模型要看到最後一句是使用者說的", async () => {
    const worldline = (await seedWorldlines())[0];
    expect((await call("/api/future-self", { ...payload, worldline, history: [] }, { ZAI_API_KEY: "k" })).status).toBe(400);
  });

  it("年份只有 5、10、20", async () => {
    const worldline = (await seedWorldlines())[0];
    expect((await call("/api/future-self", { ...payload, year: 3, worldline }, { ZAI_API_KEY: "k" })).status).toBe(400);
  });
});

describe("其他路徑", () => {
  it("健康檢查說有沒有金鑰、幾份預先產的；不是 API 的路徑交給靜態頁", async () => {
    const health = (await (await worker.fetch(new Request("https://lifego.example/api/health"), {}, {} as ExecutionContext)).json()) as { ok: boolean; model: boolean; seeds: number };
    expect(health).toEqual({ ok: true, model: false, seeds: 3 });
    const assets = { fetch: vi.fn(async () => new Response("index")) };
    const page = await worker.fetch(new Request("https://lifego.example/worldlines"), { ASSETS: assets as unknown as Fetcher }, {} as ExecutionContext);
    expect(await page.text()).toBe("index");
  });
});
