// 給模型的提示詞（日文為主：成品是給日文評審跟使用者看的）。
import type { FutureSelfRequest, Profile, ScenarioRequest } from "./contract";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** 把指標跟場面唸給未來的自己聽，他才記得自己是哪一條世界線的人 */
export function worldlineFact(worldline: FutureSelfRequest["worldline"]): string {
  const m = worldline.metrics;
  const scenes = worldline.scenes.map((scene) => `${scene.year}年後「${scene.title}」：${scene.text}（代償：${scene.tradeoff}）`).join("\n");
  return [
    `世界線の名前：${worldline.name}（${worldline.tagline}）`,
    `数値（0〜100、これは物語の雰囲気のための目安です）：自由 ${m.freedom}、安定 ${m.stability}、成長 ${m.growth}、やりがい ${m.joy}`,
    `これまでの場面：\n${scenes}`,
    `誇りに思っていること：${worldline.futureSelf.pride}`,
    `後悔していること：${worldline.futureSelf.regret}`,
  ].join("\n");
}

function profileLine(profile: Profile): string {
  return `${profile.age}歳、${profile.occupation}。大事にしていること：「${profile.values}」`;
}

/** 三條線各自的賭法：模型照這個分工，三條線才不會長得一樣 */
export const SLOTS = [
  { id: "a", role: "飛び込む道（大きな賭け。憧れとリスクの両方）", color: "#2a8cff" },
  { id: "b", role: "今の場所で深める道（残ることを選んだ場合の、意外な広がり）", color: "#e8a83c" },
  { id: "c", role: "もう一つの道（二つには入らない、第3の選択）", color: "#ff5c7a" },
] as const;
export type Slot = (typeof SLOTS)[number];

const WORLDLINE_SHAPE =
  '{"id": "a", "name": "世界線の名前", "tagline": "ひとことで", "color": "#54f0b8", "metrics": {"freedom": 0, "stability": 0, "growth": 0, "joy": 0}, "scenes": [{"year": 1, "title": "場面の題", "text": "その一日のできごと", "feeling": "その時の気持ち", "tradeoff": "その代償"}], "futureSelf": {"persona": "20年後の本人の設定", "pride": "誇り", "regret": "後悔"}, "question": "この決断に立ち向かう本人への、冒頭のひとこと（指定されたときだけ）"}';

export const WORLDLINE_SYSTEM = [
  "あなたは「LifeGo」というサービスの世界線エンジンです。",
  "ユーザーが今まさに悩んでいる人生の決断について、未来の世界線を1つ書きます。今回は指定された1本だけ。",
  "これは予言ではありません。可能性を体験してもらうための、丁寧に作ったフィクションです。",
  "",
  "ルール：",
  "- 出力は JSON ひとつだけ。前後に説明を書かない。",
  "- すべて日本語。文体はやわらかく、具体的で、広告っぽくない。",
  "- 場面は「あなたは〜している」という二人称で、その年の具体的な一日が目に浮かぶように書く。数字や場所、人の名前を入れてよい（架空のもの）。text は160字以内。",
  "- 5つの場面は 1年後・3年後・5年後・10年後・20年後。経過年数を year に入れる。",
  "- metrics は 0〜100 の整数。数値や確率をあたかも本物の予測のように断定しない。",
  "- futureSelf.persona は、その世界線の本人になりきるための設定（口調、仕事、暮らし、価値観）。300字以内。",
  "- 未来の自分は決断を正当化しない。良かったことも、つらかったことも、そのまま話す人物にする。",
  "  name は4〜10字の具体的な名前。分担の名前（飛び込む道 など）や「〜の道」をそのまま使わない。",
  "- 指定された id と color をそのまま使う。",
  "",
  `JSON の形（scenes は5つ）：${WORLDLINE_SHAPE}`,
].join("\n");

export function worldlineMessages(request: ScenarioRequest, slot: Slot, withQuestion: boolean): ChatMessage[] {
  return [
    { role: "system", content: WORLDLINE_SYSTEM },
    {
      role: "user",
      content: [
        `今回あなたが書く世界線：id "${slot.id}"、色 ${slot.color}。${slot.role}。`,
        `決断：${request.decisionTitle}`,
        `背景：${request.prompt}`,
        `本人：${profileLine(request.profile)}`,
        withQuestion ? "この世界線には question（冒頭のひとこと）も付けてください。" : "question は付けないでください。",
      ].join("\n"),
    },
  ];
}

export function futureSelfMessages(request: FutureSelfRequest): ChatMessage[] {
  const system = [
    `あなたは、LifeGo のユーザーの「${request.year}年後の本人」です。`,
    `今まさに「${request.decisionTitle}」で悩んでいる自分に、${request.year}年後から話しかけます。`,
    "",
    "人物設定：",
    request.worldline.futureSelf.persona,
    "",
    worldlineFact(request.worldline),
    "",
    "ルール：",
    "- 一人称は「私」。ユーザーのことは「あなた」と呼ぶ。日本語の話し言葉で。",
    "- 120字以内。一度にひとつのことだけ話す。",
    "- 決断を押し付けない。「こっちが正しい」と言わない。良かったことと、つらかったことの両方を、聞かれたことに応じて話す。",
    "- 嘘はつかない。分からないことは「分からない」と言う。未来を約束しない。",
  ].join("\n");
  return [
    { role: "system", content: system },
    ...request.history.map((turn) => ({ role: turn.role === "user" ? ("user" as const) : ("assistant" as const), content: turn.text })),
  ];
}
