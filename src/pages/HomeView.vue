<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { DECISIONS } from "@shared/decisions";
import { generateScenario } from "@/lib/api";
import { life, request } from "@/lib/store";

/**
 * 第一幕：選一個正在煩的決定、說自己是誰，然後把世界線打開。
 * 一個畫面做完，不換頁：比賽現場的人三分鐘內要走到「哇」的那一下。
 */
const router = useRouter();
const CUSTOM = "custom";
const custom = ref(life.decisionId === CUSTOM ? life.decisionTitle : "");
const busy = ref(false);
const failed = ref(false);

const valid = computed(
  () => life.profile.occupation.trim().length > 0 && life.profile.values.trim().length > 0 && (life.decisionId !== CUSTOM || custom.value.trim().length >= 6),
);

function pick(id: string): void {
  life.decisionId = id;
  failed.value = false;
}

async function open(): Promise<void> {
  busy.value = true;
  failed.value = false;
  const preset = DECISIONS.find((decision) => decision.id === life.decisionId);
  life.decisionTitle = preset ? preset.title : custom.value.trim();
  life.prompt = preset ? preset.prompt : `今まさに悩んでいる決断：${custom.value.trim()}`;
  try {
    life.scenario = await generateScenario(request());
    life.worldline = null;
    await router.push("/worldlines");
  } catch {
    failed.value = true;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="sky min-h-dvh">
    <div class="mx-auto flex min-h-dvh max-w-[46rem] flex-col justify-center px-6 py-16">
      <p class="m-0 text-[0.8rem] font-bold tracking-[0.3em] text-[var(--color-haze)]">LIFEGO</p>
      <h1 class="display m-0 mt-4 text-[2.2rem] font-semibold sm:text-[3rem]">
        もし、あの時、<br />
        違う選択をしていたら。
      </h1>
      <p class="m-0 mt-5 max-w-[34rem] text-[0.98rem] leading-[1.9] text-[var(--color-haze)]">
        転職、起業、海外移住。人生には、簡単にはやり直せない選択があります。
        LifeGoは、その決断から生まれる3つの未来の世界線をひらきます。未来の自分と話して、まだ知らない人生を、体験してください。
      </p>

      <section class="mt-10" aria-label="決断を選ぶ">
        <h2 class="m-0 text-[0.8rem] font-bold tracking-[0.2em] text-[var(--color-haze)]">いま、何で迷っていますか</h2>
        <div class="mt-3 grid gap-3 sm:grid-cols-3">
          <button
            v-for="decision in DECISIONS"
            :key="decision.id"
            type="button"
            class="panel px-4 py-4 text-left transition-[border-color,transform,background] duration-200 hover:-translate-y-0.5"
            :class="life.decisionId === decision.id ? 'border-[rgba(150,165,255,0.8)]!' : ''"
            :aria-pressed="life.decisionId === decision.id"
            :data-testid="`decision-${decision.id}`"
            @click="pick(decision.id)"
          >
            <span class="display block text-[1.05rem] leading-relaxed">{{ decision.title }}</span>
          </button>
          <label class="panel block px-4 py-3.5 sm:col-span-3" :class="life.decisionId === CUSTOM ? 'border-[rgba(150,165,255,0.8)]!' : ''">
            <textarea
              v-model="custom"
              class="field resize-none border-0 bg-transparent p-0 text-[0.95rem] leading-relaxed placeholder:text-[var(--color-dim)]"
              rows="1"
              placeholder="自分の決断を書く（例：このまま東京にいるか、地元に戻るか）"
              data-testid="decision-custom"
              @focus="pick(CUSTOM)"
            ></textarea>
          </label>
        </div>
      </section>

      <section class="mt-8" aria-label="あなたのこと">
        <h2 class="m-0 text-[0.8rem] font-bold tracking-[0.2em] text-[var(--color-haze)]">あなたのこと</h2>
        <div class="mt-3 grid gap-3 sm:grid-cols-3">
          <label class="block">
            <span class="mb-1 block text-[0.75rem] text-[var(--color-haze)]">年齢</span>
            <input v-model.number="life.profile.age" class="field num" type="number" min="15" max="90" data-testid="profile-age" />
          </label>
          <label class="block">
            <span class="mb-1 block text-[0.75rem] text-[var(--color-haze)]">仕事</span>
            <input v-model="life.profile.occupation" class="field" type="text" maxlength="40" placeholder="会社員" data-testid="profile-occupation" />
          </label>
          <label class="block">
            <span class="mb-1 block text-[0.75rem] text-[var(--color-haze)]">大事にしていること</span>
            <input v-model="life.profile.values" class="field" type="text" maxlength="120" placeholder="成長と、大切な人との時間" data-testid="profile-values" />
          </label>
        </div>
      </section>

      <div class="mt-10 flex flex-wrap items-center gap-4">
        <button type="button" class="primary relative overflow-hidden text-[1rem]" :disabled="busy || !valid" data-testid="open-worldlines" @click="open">
          <template v-if="busy">
            <span aria-hidden="true" class="pulse-line bg-[rgba(190,200,255,0.8)]"></span>
            3つの世界線を描いています…
          </template>
          <template v-else>世界線をひらく</template>
        </button>
        <p v-if="failed" class="m-0 text-[0.85rem] text-[#ff9db0]" data-testid="open-failed">うまく描けませんでした。もう一度押してください。</p>
      </div>

      <p class="m-0 mt-12 text-[0.72rem] leading-relaxed text-[var(--color-dim)]">
        LifeGoは未来を予言しません。可能性を体験するためのシミュレーションです。数値は物語の雰囲気のための目安です。
      </p>
    </div>
  </main>
</template>
