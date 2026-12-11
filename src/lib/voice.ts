/** 未來的自己在說話：用瀏覽器內建的日文聲音。沒有日文聲音、或使用者關掉的時候，只顯示文字。 */
let enabled = true;

export function voiceEnabled(): boolean {
  return enabled;
}

export function setVoice(on: boolean): void {
  enabled = on;
  if (!on) window.speechSynthesis.cancel();
}

function japaneseVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  // 好聽的優先：Apple 的日文聲音 > Google 的 > 其他 ja
  const ja = voices.filter((voice) => /^ja/i.test(voice.lang));
  return ja.find((voice) => /Kyoko|Otoya|Hattori|Kyoko/i.test(voice.name)) ?? ja.find((voice) => /Google/i.test(voice.name)) ?? ja[0] ?? null;
}

/** 念出一句。回傳「大概幾毫秒唸完」，畫面用這個速度把字播出來 */
export function speak(text: string): number {
  if (!enabled || !("speechSynthesis" in window)) return Math.min(9000, 260 * text.length);
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.replace(/「|」|（|）/g, ""));
  const voice = japaneseVoice();
  if (voice) utterance.voice = voice;
  utterance.lang = "ja-JP";
  utterance.rate = 0.96;
  utterance.pitch = 0.92;
  window.speechSynthesis.speak(utterance);
  return Math.min(11000, 300 * text.length);
}

export function stopSpeaking(): void {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}
