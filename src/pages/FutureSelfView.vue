<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { askFutureSelf } from "@/lib/api";
import { life, worldlineOf } from "@/lib/store";
import { setVoice, speak, stopSpeaking, voiceEnabled } from "@/lib/voice";

/**
 * 第三幕：跟未來的自己說話。選一條世界線、選幾年後，他先開口。
 * 回答一邊唸一邊逐字出現（速度照唸的長度），像真的有人在線的另一頭。
 */
const route = useRoute();
const router = useRouter();
const YEARS = [5, 10, 20] as const;
type Year = (typeof YEARS)[number];
type Turn = { role: "user" | "future"; text: string };

const worldline = computed(() => worldlineOf(String(route.params.id)) ?? life.worldline);
const year = ref<Year>(route.query.year === "10" ? 10 : route.query.year === "20" ? 20 : 5);
const history = ref<Turn[]>([]);
const typing = ref("");
const thinking = ref(false);
const draft = ref("");
const muted = ref(!voiceEnabled());
const failed = ref(false);
const log = ref<HTMLElement | null>(null);

/** 開場的第一句是未來的自己在說：這一句使用者的話不顯示 */
const INTRO: Record<Year, string> = {
  5: "やあ。5年後の私なんだね。まず、ひとことだけ。",
  10: "10年後の私なんだね。まず、ひとことだけ。",
  20: "20年後の私なんだね。まず、ひとことだけ。",
};
const SUGGESTIONS = ["あの選択をして、一番変わったことは？", "いちばん辛かったときは？", "いま、幸せ？", "あの時、迷ったままだったら？"];

let controller: AbortController | null = null;
let typeTimer = 0;

async function scrollDown(): Promise<void> {
  await nextTick();
  log.value?.scrollTo({ top: log.value.scrollHeight });
}

function typewrite(text: string): void {
  window.clearInterval(typeTimer);
  typing.value = "";
  const total = speak(text);
  const step = Math.max(24, total / text.length);
  let shown = 0;
  typeTimer = window.setInterval(() => {
    shown += 1;
    typing.value = text.slice(0, shown);
    void scrollDown();
    if (shown >= text.length) {
      window.clearInterval(typeTimer);
      history.value.push({ role: "future", text });
      typing.value = "";
    }
  }, step);
}

async function send(text: string, showQuestion = true): Promise<void> {
  const line = worldline.value;
  const question = text.trim();
  if (!line || !question || thinking.value) return;
  if (showQuestion) history.value.push({ role: "user", text: question });
  draft.value = "";
  thinking.value = true;
  failed.value = false;
  controller?.abort();
  controller = new AbortController();
  await scrollDown();
  try {
    const reply = await askFutureSelf(
      // 開場那一句沒有顯示在畫面上，但要一起送：模型要看到最後一句是使用者說的
      { worldline: line, year: year.value, decisionTitle: life.decisionTitle, history: (showQuestion ? history.value : [...history.value, { role: "user" as const, text: question }]).slice(-10) },
      controller.signal,
    );
    thinking.value = false;
    typewrite(reply.reply);
  } catch {
    if (controller.signal.aborted) return;
    thinking.value = false;
    failed.value = true;
  }
}

function switchYear(next: Year): void {
  if (next === year.value) return;
  year.value = next;
  void router.replace({ query: { year: next } });
}

function toggleVoice(): void {
  muted.value = !muted.value;
  setVoice(!muted.value);
  if (muted.value) window.clearInterval(typeTimer);
}

/** 換年 or 換線：重新開始一段對話 */
watch(
  () => [worldline.value?.id, year.value],
  () => {
    controller?.abort();
    stopSpeaking();
    window.clearInterval(typeTimer);
    typing.value = "";
    history.value = [];
    if (worldline.value) void send(INTRO[year.value], false);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  controller?.abort();
  stopSpeaking();
  window.clearInterval(typeTimer);
});
</script>

<template>
  <main v-if="worldline" class="sky flex h-dvh flex-col">
    <header class="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 pt-5 sm:px-8">
      <button type="button" class="ghost shrink-0" aria-label="戻る" data-testid="back" @click="router.push('/worldlines')">←</button>
      <div class="min-w-0 flex-1">
        <p class="m-0 hidden text-[0.72rem] tracking-[0.2em] text-[var(--color-haze)] sm:block">FUTURE SELF</p>
        <h1 class="display m-0 truncate text-[1.05rem] font-semibold sm:text-[1.25rem]" data-testid="future-title">
          <span class="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" :style="{ background: worldline.color, boxShadow: `0 0 16px ${worldline.color}` }"></span>{{ year }}年後のあなた
        </h1>
      </div>
      <button type="button" class="ghost shrink-0 whitespace-nowrap" :aria-pressed="!muted" data-testid="voice-toggle" @click="toggleVoice">{{ muted ? "声：オフ" : "声：オン" }}</button>
      <!-- 手機上年份那一排換到第二行、置中；寬的畫面跟標題同一行 -->
      <div class="flex w-full justify-center sm:w-auto sm:justify-start" role="tablist" aria-label="何年後">
        <div class="flex gap-1 rounded-full border border-[var(--color-line)] bg-white/5 p-1">
          <button
            v-for="item in YEARS"
            :key="item"
            type="button"
            role="tab"
            class="num rounded-full px-3.5 py-1.5 text-[0.82rem] font-bold transition-[background,color] duration-200"
            :class="year === item ? 'bg-[rgba(150,165,255,0.9)] text-[#0a0a16]' : 'text-[var(--color-haze)]'"
            :aria-selected="year === item"
            :data-testid="`year-${item}`"
            @click="switchYear(item)"
          >
            {{ item }}年後
          </button>
        </div>
      </div>
    </header>

    <section ref="log" class="mx-auto flex min-h-0 w-full max-w-[44rem] flex-1 flex-col gap-4 overflow-y-auto px-5 py-8 sm:px-8" aria-label="会話" data-testid="future-log">
      <div class="mx-auto max-w-[30rem] text-center">
        <p class="display m-0 text-[1rem] leading-relaxed" :style="{ color: worldline.color }">「{{ worldline.name }}」の世界線</p>
        <p class="m-0 mt-1 text-[0.8rem] leading-relaxed text-[var(--color-haze)]">{{ worldline.tagline }}</p>
      </div>
      <div
        v-for="(turn, index) in history"
        :key="index"
        class="max-w-[85%] rounded-2xl px-4 py-3 text-[0.95rem] leading-[1.85] sm:max-w-[75%]"
        :class="turn.role === 'user' ? 'self-end bg-[rgba(150,165,255,0.18)]' : 'self-start bg-white/6'"
        :data-testid="turn.role === 'user' ? 'bubble-user' : 'bubble-future'"
      >
        <template v-if="turn.role === 'future'">
          <span class="mr-2 inline-block h-2 w-2 rounded-full align-middle" :style="{ background: worldline.color }"></span>{{ turn.text }}
        </template>
        <template v-else>{{ turn.text }}</template>
      </div>
      <div v-if="typing || thinking" class="max-w-[85%] self-start rounded-2xl bg-white/6 px-4 py-3 text-[0.95rem] leading-[1.85] sm:max-w-[75%]" data-testid="bubble-typing">
        <span class="mr-2 inline-block h-2 w-2 animate-pulse rounded-full align-middle" :style="{ background: worldline.color }"></span>{{ typing || "…" }}
      </div>
      <p v-if="failed" class="m-0 self-start text-[0.82rem] text-[#ff9db0]" data-testid="future-failed">つながりませんでした。もう一度送ってください。</p>
      <div v-if="history.length <= 1 && !thinking" class="flex flex-wrap gap-2 self-start" data-testid="suggestions">
        <button v-for="item in SUGGESTIONS" :key="item" type="button" class="ghost" @click="send(item)">{{ item }}</button>
      </div>
    </section>

    <form class="border-t border-[var(--color-line)] bg-[rgba(7,7,15,0.85)] px-5 py-4 backdrop-blur-md sm:px-8" data-testid="future-form" @submit.prevent="send(draft)">
      <div class="mx-auto flex max-w-[44rem] items-center gap-2">
        <input v-model="draft" class="field" type="text" maxlength="300" autocomplete="off" placeholder="未来の自分に聞きたいこと" aria-label="未来の自分に聞きたいこと" data-testid="future-input" />
        <button type="submit" class="primary shrink-0 px-5 py-2.5" :disabled="thinking || !draft.trim()" data-testid="future-send">送る</button>
      </div>
      <p class="mx-auto m-0 mt-2 max-w-[44rem] text-[0.68rem] text-[var(--color-dim)]">これはAIが生成したフィクションです。未来の予言ではありません。</p>
    </form>
  </main>
  <main v-else class="sky min-h-dvh">
    <div class="mx-auto max-w-[30rem] px-6 py-24 text-center">
      <p class="display m-0 text-[1.3rem]">世界線が選ばれていません。</p>
      <RouterLink class="primary mt-6" to="/">はじめから</RouterLink>
    </div>
  </main>
</template>
