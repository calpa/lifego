// LifeGo 的資料契約：Worker 跟前端共用。模型回來的東西先過這裡，不合的就當沒生成。
import { z } from "zod";

const score = z.number().int().min(0).max(100);
const text = (max: number) => z.string().min(1).max(max);

/** 使用者自己打的三件事 */
export const ProfileSchema = z.object({
  age: z.number().int().min(15).max(90),
  occupation: text(40),
  values: text(120),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** 一個場面：幾年後的某一天，用第二人稱寫 */
export const SceneSchema = z.object({
  year: z.number().int().min(1).max(30),
  title: text(40),
  text: text(260),
  feeling: text(60),
  tradeoff: text(120),
  /** 給圖像模型的一句英文，不給人看。模型偶爾會漏掉：漏了就當沒有圖，不為了這個丟掉整份 */
  image: z.string().max(320).catch(""),
});
export type Scene = z.infer<typeof SceneSchema>;

export const VOICES = ["warm", "calm", "bright", "quiet"] as const;
export type Voice = (typeof VOICES)[number];

export const WorldlineSchema = z.object({
  id: z.enum(["a", "b", "c"]),
  name: text(40),
  tagline: text(90),
  /** 模型有時候給大寫的：大小寫都收，存成小寫 */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((value) => value.toLowerCase()),
  metrics: z.object({ freedom: score, stability: score, growth: score, joy: score }),
  /** 1、3、5、10、20 年後，各一個 */
  scenes: z.array(SceneSchema).length(5),
  futureSelf: z.object({
    persona: text(700),
    pride: text(120),
    regret: text(120),
  }),
});
export type Worldline = z.infer<typeof WorldlineSchema>;

export const ScenarioSchema = z.object({
  id: text(40),
  decisionId: text(40),
  decisionTitle: text(80),
  profile: ProfileSchema,
  /** 開場的一句話：「もし、○○していたら？」 */
  question: text(160),
  worldlines: z.array(WorldlineSchema).length(3),
  /** 是不是預先產好的那一份（模型沒回、或離線的時候） */
  fallback: z.boolean(),
});
export type Scenario = z.infer<typeof ScenarioSchema>;

/**
 * 模型一次只寫一條世界線（三條同時打三通，快很多）。編號由 Worker 指定，模型照著寫。
 * 開場的那一句只要一條線附就好（Worker 取第一個有附的）。
 */
export const RawWorldlineSchema = z.object({
  id: z.enum(["a", "b", "c"]),
  name: text(40),
  tagline: text(90),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((value) => value.toLowerCase()),
  metrics: z.object({ freedom: score, stability: score, growth: score, joy: score }),
  scenes: z.array(SceneSchema).length(5),
  futureSelf: z.object({
    persona: text(700),
    pride: text(120),
    regret: text(120),
  }),
  question: text(160).optional(),
});
export type RawWorldline = z.infer<typeof RawWorldlineSchema>;

export const ScenarioRequestSchema = z.object({
  decisionId: text(40),
  decisionTitle: text(80),
  /** 這個決定的背景，給模型讀 */
  prompt: text(400),
  profile: ProfileSchema,
});
export type ScenarioRequest = z.infer<typeof ScenarioRequestSchema>;

export const FutureSelfRequestSchema = z.object({
  worldline: WorldlineSchema,
  year: z.union([z.literal(5), z.literal(10), z.literal(20)]),
  decisionTitle: text(80),
  /** 到目前為止的對話，最後一則是使用者剛問的 */
  // 至少要有一句（最後一句是使用者說的）：空的對話打過去模型只看到設定，一定失敗
  history: z.array(z.object({ role: z.enum(["user", "future"]), text: text(600) })).min(1).max(12),
});
export type FutureSelfRequest = z.infer<typeof FutureSelfRequestSchema>;

export const FutureSelfReplySchema = z.object({ reply: text(500) });
export type FutureSelfReply = z.infer<typeof FutureSelfReplySchema>;
