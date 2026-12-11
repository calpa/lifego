<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import type { Scene, Worldline } from "@shared/contract";
import WorldlineCanvas from "@/components/WorldlineCanvas.vue";
import { life, worldlineOf } from "@/lib/store";

/**
 * 第二幕：三條世界線攤開。右邊是三張卡（名字、一句話、四個指標），點光點看那一年的一天。
 * 選了一條線，其他兩條變淡：這就是「走進其中一個人生」的感覺。
 */
const router = useRouter();
const scenario = computed(() => life.scenario);
const active = ref<string | null>(null);
const scene = ref<Scene | null>(null);

const METRICS = [
  { key: "freedom", label: "自由" },
  { key: "stability", label: "安定" },
  { key: "growth", label: "成長" },
  { key: "joy", label: "やりがい" },
] as const;

const worldline = computed<Worldline | null>(() => (scenario.value && active.value ? worldlineOf(active.value) : null));

function focus(id: string): void {
  active.value = active.value === id ? null : id;
}

function openNode(id: string, index: number): void {
  const found = worldlineOf(id);
  if (!found) return;
  active.value = id;
  scene.value = found.scenes[index] ?? null;
}

/** 場面的年份是 1、3、5、10、20；能聊的未來的自己只有 5、10、20 年後，就近 */
function nearestYear(year: number): number {
  return year <= 5 ? 5 : year <= 10 ? 10 : 20;
}

function talk(id: string, year = 5): void {
  life.worldline = worldlineOf(id);
  void router.push({ path: `/future/${id}`, query: { year } });
}

function art(color: string): Record<string, string> {
  const soft = `${color}55`;
  return { background: `radial-gradient(60% 70% at 30% 30%, ${soft}, transparent 70%), radial-gradient(50% 60% at 75% 70%, rgba(120,140,255,0.35), transparent 70%), #0b0b18` };
}
</script>

<template>
  <main v-if="scenario" class="sky flex min-h-dvh flex-col">
    <header class="flex items-start gap-4 px-5 pt-5 sm:px-8">
      <button type="button" class="ghost shrink-0" aria-label="戻る" data-testid="back" @click="router.push('/')">←</button>
      <div class="min-w-0 flex-1">
        <h1 class="display m-0 text-[1.15rem] font-semibold leading-relaxed sm:text-[1.45rem]" data-testid="question">{{ scenario.question }}</h1>
        <!-- 一行寫完：模板裡換行會多出一個空白，句號會被擠到下一行 -->
        <p class="m-0 mt-1 text-[0.72rem] text-[var(--color-dim)]" data-testid="fallback-note">{{ scenario.fallback ? "あらかじめ用意した世界線です。" : "あなたのために今、描かれた世界線です。" }} 未来の予言ではなく、可能性を体験するためのシミュレーションです。</p>
      </div>
    </header>

    <div class="grid min-h-0 flex-1 gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[minmax(0,1fr)] lg:p-5">
      <section class="panel relative min-h-[58vh] overflow-hidden lg:min-h-0" aria-label="3つの世界線">
        <WorldlineCanvas :scenario="scenario" :active="active" @node="openNode" />
        <p class="pointer-events-none absolute bottom-3 left-4 m-0 text-[0.72rem] text-[var(--color-haze)]">光の点を押すと、その年の一日が見られます。</p>
      </section>

      <aside class="flex min-h-0 flex-col gap-3 lg:overflow-y-auto" aria-label="世界線の一覧">
        <button
          v-for="item in scenario.worldlines"
          :key="item.id"
          type="button"
          class="panel px-4 py-4 text-left transition-[border-color,opacity,transform] duration-200 hover:-translate-y-0.5"
          :class="active === item.id ? 'border-current!' : ''"
          :style="{ color: item.color, opacity: active === null || active === item.id ? 1 : 0.45 }"
          :aria-pressed="active === item.id"
          :data-testid="`worldline-${item.id}`"
          @click="focus(item.id)"
        >
          <span class="display block text-[1.2rem] leading-snug">{{ item.name }}</span>
          <span class="mt-1 block text-[0.82rem] leading-relaxed text-[var(--color-haze)]">{{ item.tagline }}</span>
          <span class="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
            <span v-for="metric in METRICS" :key="metric.key" class="block">
              <span class="flex items-baseline justify-between text-[0.7rem] text-[var(--color-haze)]">
                <span>{{ metric.label }}</span><span class="num">{{ item.metrics[metric.key] }}</span>
              </span>
              <span class="block h-1 overflow-hidden rounded-full bg-white/10">
                <span class="block h-full rounded-full" :style="{ width: `${item.metrics[metric.key]}%`, background: item.color }"></span>
              </span>
            </span>
          </span>
          <span class="ghost mt-4" :style="{ borderColor: item.color }" :data-testid="`talk-${item.id}`" @click.stop="talk(item.id)">未来の自分と話す →</span>
        </button>
      </aside>
    </div>

    <div v-if="scene && worldline" class="veil fixed inset-0 z-20 flex items-end justify-center bg-[rgba(4,4,10,0.78)] p-3 backdrop-blur-sm sm:items-center" role="dialog" aria-modal="true" aria-label="その日の場面" data-testid="scene-dialog" @click.self="scene = null">
      <article class="panel rise max-h-[88vh] w-full max-w-[34rem] overflow-auto">
        <div class="relative h-44" :style="art(worldline.color)">
          <span class="num absolute left-4 top-4 rounded-full bg-[rgba(7,7,15,0.7)] px-3 py-1 text-[0.8rem] font-bold" :style="{ color: worldline.color }">{{ scene.year }}年後</span>
          <button type="button" class="ghost absolute right-3 top-3" aria-label="閉じる" data-testid="scene-close" @click="scene = null">✕</button>
        </div>
        <div class="p-5 sm:p-6">
          <h2 class="display m-0 text-[1.35rem] leading-snug">{{ scene.title }}</h2>
          <p class="m-0 mt-3 text-[0.95rem] leading-[1.95]">{{ scene.text }}</p>
          <dl class="m-0 mt-4 grid gap-2 text-[0.82rem] sm:grid-cols-2">
            <div class="rounded-xl bg-white/5 p-3"><dt class="text-[0.7rem] text-[var(--color-haze)]">その時の気持ち</dt><dd class="m-0 mt-0.5">{{ scene.feeling }}</dd></div>
            <div class="rounded-xl bg-white/5 p-3"><dt class="text-[0.7rem] text-[var(--color-haze)]">その代償</dt><dd class="m-0 mt-0.5">{{ scene.tradeoff }}</dd></div>
          </dl>
          <div class="mt-5 flex flex-wrap gap-2">
            <button type="button" class="primary" data-testid="scene-talk" @click="talk(worldline.id, nearestYear(scene.year))">この世界線の未来の自分と話す</button>
            <button type="button" class="ghost" @click="scene = null">ほかの年も見る</button>
          </div>
        </div>
      </article>
    </div>
  </main>
  <main v-else class="sky min-h-dvh">
    <div class="mx-auto max-w-[30rem] px-6 py-24 text-center">
      <p class="display m-0 text-[1.3rem]">まだ世界線がありません。</p>
      <RouterLink class="primary mt-6" to="/">はじめから</RouterLink>
    </div>
  </main>
</template>
