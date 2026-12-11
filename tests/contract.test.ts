import { describe, expect, it } from "vitest";
import { DECISIONS } from "../shared/decisions";
import { ProfileSchema, RawWorldlineSchema, ScenarioRequestSchema } from "../shared/contract";
import { SLOTS, futureSelfMessages, worldlineMessages } from "../shared/prompts";
import { seeds } from "../worker/seeds";

const request = {
  decisionId: "career",
  decisionTitle: DECISIONS[0]!.title,
  prompt: DECISIONS[0]!.prompt,
  profile: { age: 32, occupation: "ソフトウェアエンジニア", values: "成長と、大切な人との時間" },
};

describe("契約", () => {
  it("預先生好的三份世界線都合契約，而且每一個決定都有一份", () => {
    expect(seeds.map((seed) => seed.decisionId)).toEqual(DECISIONS.map((decision) => decision.id));
    for (const seed of seeds) {
      expect(seed.worldlines.map((worldline) => worldline.scenes.map((scene) => scene.year))).toEqual([
        [1, 3, 5, 10, 20],
        [1, 3, 5, 10, 20],
        [1, 3, 5, 10, 20],
      ]);
      for (const worldline of seed.worldlines) {
        expect(worldline.color).toMatch(/^#[0-9a-f]{6}$/);
        expect(worldline.futureSelf.persona.length).toBeGreaterThan(20);
      }
    }
  });

  it("模型漏掉圖的說明、或顏色給大寫，還是收：不為了一個欄位丟掉整份", () => {
    const first = seeds[0]!.worldlines[0]!;
    const raw = { ...first, scenes: first.scenes.map((scene) => ({ ...scene })), color: "#ABCDEF" };
    delete (raw.scenes[0] as Partial<(typeof raw.scenes)[number]>).image;
    const parsed = RawWorldlineSchema.safeParse(raw);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      // 顏色的最後說法在 Worker（按分工給），這裡只管收不收
      expect(parsed.data.color).toBe("#ABCDEF");
      expect(parsed.data.scenes[0]!.image).toBe("");
    }
    // 編號模型寫錯也收：最後是 Worker 按分工決定的；顏色不是十六進位就不收
    expect(RawWorldlineSchema.safeParse({ ...raw, id: "d" }).success).toBe(true);
    expect(RawWorldlineSchema.safeParse({ ...raw, color: "red" }).success).toBe(false);
    expect(RawWorldlineSchema.safeParse({ ...raw, scenes: raw.scenes.slice(0, 4) }).success).toBe(false);
  });

  it("本人說的三件事有範圍：年齡 15 到 90，職業跟在意的事不能是空的", () => {
    expect(ProfileSchema.safeParse({ age: 32, occupation: "会社員", values: "家族" }).success).toBe(true);
    expect(ProfileSchema.safeParse({ age: 10, occupation: "会社員", values: "家族" }).success).toBe(false);
    expect(ProfileSchema.safeParse({ age: 32, occupation: "", values: "家族" }).success).toBe(false);
    expect(ScenarioRequestSchema.safeParse({ ...request, decisionTitle: "" }).success).toBe(false);
    expect(ScenarioRequestSchema.safeParse({ ...request, prompt: "x".repeat(401) }).success).toBe(false);
  });
});

describe("提示詞", () => {
  it("每一條線的提示帶著決定、背景、本人跟那一條線的分工；只有第一通要開場的那一句", () => {
    const first = worldlineMessages(request, SLOTS[0], true);
    expect(first[0]!.role).toBe("system");
    expect(first[1]!.content).toContain(DECISIONS[0]!.title);
    expect(first[1]!.content).toContain("32歳");
    expect(first[1]!.content).toContain('id "a"');
    expect(first[1]!.content).toContain("question（冒頭のひとこと）も付けて");
    const second = worldlineMessages(request, SLOTS[1], false);
    expect(second[1]!.content).toContain('id "b"');
    expect(second[1]!.content).toContain("question は付けないでください");
    expect(new Set(SLOTS.map((slot) => slot.id))).toEqual(new Set(["a", "b", "c"]));
  });

  it("未來的自己的提示帶著那一條線跟年份", () => {
    const worldline = seeds[0]!.worldlines[0]!;
    const chat = futureSelfMessages({ worldline, year: 10, decisionTitle: request.decisionTitle, history: [{ role: "user", text: "いま、幸せ？" }] });
    expect(chat[0]!.content).toContain("10年後の本人");
    expect(chat[0]!.content).toContain(worldline.name);
    expect(chat.slice(1)).toEqual([{ role: "user", content: "いま、幸せ？" }]);
  });
});
