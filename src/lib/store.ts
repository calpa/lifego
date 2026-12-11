import { reactive, watch } from "vue";
import { ScenarioSchema, type Profile, type Scenario, type ScenarioRequest, type Worldline } from "@shared/contract";

/** 現在這一次的人生：選了哪個決定、本人是誰、生出來的世界線。重新整理也不會丟。 */
interface Life {
  decisionId: string;
  decisionTitle: string;
  prompt: string;
  profile: Profile;
  scenario: Scenario | null;
  worldline: Worldline | null;
}

const KEY = "lifego-life";

function read(): Partial<Life> {
  try {
    const saved = sessionStorage.getItem(KEY);
    return saved ? (JSON.parse(saved) as Partial<Life>) : {};
  } catch {
    return {};
  }
}

const saved = read();
const parsed = ScenarioSchema.safeParse(saved.scenario);

export const life = reactive<Life>({
  decisionId: typeof saved.decisionId === "string" ? saved.decisionId : "career",
  decisionTitle: saved.decisionTitle ?? "",
  prompt: saved.prompt ?? "",
  profile: saved.profile ?? { age: 30, occupation: "会社員", values: "大切な人との時間" },
  scenario: parsed.success ? parsed.data : null,
  worldline: null,
});

watch(
  life,
  () => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(life));
    } catch {
      // 存不進去就每次重來，不影響使用
    }
  },
  { deep: true },
);

export function request(): ScenarioRequest {
  return { decisionId: life.decisionId, decisionTitle: life.decisionTitle, prompt: life.prompt, profile: life.profile };
}

export function worldlineOf(id: string): Worldline | null {
  return life.scenario?.worldlines.find((worldline) => worldline.id === id) ?? null;
}
