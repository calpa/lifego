// 首頁的三張決定卡。id 跟 worker/seed/*.json 的檔名一樣：模型沒回來的時候退回那一份。
export const DECISIONS = [
  {
    id: "career",
    title: "この会社に残るか、外に出るか",
    prompt: "30代のエンジニア。今の会社は安定しているが、成長を実感しにくい。大手に転職するか、今の場所で専門を深めるか、独立するか。",
  },
  {
    id: "startup",
    title: "会社を辞めて、自分の仕事をつくるか",
    prompt: "会社員として働きながら、自分でつくりたいサービスがある。辞めて起業するか、副業から始めるか、ここで思い切って諦めるか。",
  },
  {
    id: "abroad",
    title: "暮らしを海外に移すか",
    prompt: "今の暮らしは快適だが、このままでいいのかという気持ちがずっとある。海外に移住するか、今の街で根を下ろすか、長い旅に出るか。",
  },
] as const;

export type Decision = (typeof DECISIONS)[number];
