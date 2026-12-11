# 宣傳影片的音樂床：自己合成的，沒有授權問題。
# 四個和弦輪流（Am9 → Fmaj7 → Cmaj7 → G6），每一個是疊起來的正弦波，慢慢地進、慢慢地出；
# 上面加稀疏的撥弦（和弦音，指數衰減）。輸出 44.1 kHz 立體聲 WAV。
#   uv run --with numpy --with scipy python promo/bed.py <秒數> <輸出檔>
import sys
import wave

import numpy as np
from scipy.signal import butter, sosfilt

SR = 44_100
seconds = float(sys.argv[1])
out = sys.argv[2]

# MIDI 音高：A2 = 45
CHORDS = [
    [45, 52, 59, 60, 64, 67, 71],  # Am9：A E A C E G B
    [41, 48, 57, 60, 64, 67, 69],  # Fmaj7：F C A C E G A
    [48, 55, 60, 64, 67, 71, 74],  # Cmaj7：C G C E G B D
    [43, 50, 59, 62, 64, 67, 69],  # G6：G D B D E G A
]
OVERLAP = 2.6


def hz(note: float) -> float:
    return 440.0 * 2 ** ((note - 69) / 12)


def tone(freq: float, length: int, phases: np.ndarray) -> np.ndarray:
    t = np.arange(length) / SR
    vibrato = 1 + 0.0012 * np.sin(2 * np.pi * 0.21 * t + phases[0])
    voice = np.sin(2 * np.pi * freq * vibrato * t + phases[1])
    voice += 0.42 * np.sin(2 * np.pi * 2 * freq * t + phases[2])
    voice += 0.16 * np.sin(2 * np.pi * 3 * freq * t + phases[3])
    return voice


total = int(seconds * SR) + SR
left = np.zeros(total)
right = np.zeros(total)
rng = np.random.default_rng(7)

# 每一個和弦待 span 秒，跟隔壁重疊 OVERLAP 秒（交叉淡出）。全曲 8 個和弦。
span = seconds / 8 + OVERLAP
starts = np.arange(0, seconds, span - OVERLAP)
for index, start in enumerate(starts):
    chord = CHORDS[index % len(CHORDS)]
    begin = int(start * SR)
    length = int(span * SR)
    envelope = np.ones(length)
    attack = int(2.2 * SR)
    release = int(OVERLAP * SR)
    envelope[:attack] = np.linspace(0, 1, attack) ** 1.6
    envelope[-release:] *= np.linspace(1, 0, release) ** 1.2
    for note in chord:
        gain = 0.5 if note < 50 else 0.3
        phases = rng.uniform(0, 6.28, 4)
        # 左右各微微調不一樣的音高：聽起來寬，但不會晃
        voice_l = tone(hz(note) * 1.0015, length, phases) * envelope * gain
        voice_r = tone(hz(note) * 0.9985, length, phases) * envelope * gain
        end = min(total, begin + length)
        left[begin:end] += voice_l[: end - begin]
        right[begin:end] += voice_r[: end - begin]

# 撥弦：每 1.45 秒一個音，從和弦音裡挑偏高的，衰減約 1.6 秒
for index, start in enumerate(np.arange(1.2, seconds - 1.5, 1.45)):
    chord_index = min(int(start // (span - OVERLAP)), len(starts) - 1)
    pool = CHORDS[chord_index % len(CHORDS)][3:]
    note = pool[(index * 3 + index // 3) % len(pool)] + 12
    length = int(1.9 * SR)
    t = np.arange(length) / SR
    pluck = (np.sin(2 * np.pi * hz(note) * t) + 0.3 * np.sin(2 * np.pi * 2 * hz(note) * t)) * np.exp(-t * 3.1)
    pluck *= 0.11
    begin = int(start * SR)
    end = min(total, begin + length)
    pan = 0.5 + 0.3 * np.sin(index * 1.7)
    left[begin:end] += pluck[: end - begin] * (1 - pan)
    right[begin:end] += pluck[: end - begin] * pan

# 低通：把尖尖的高頻收掉，留柔柔的鋪底
sos = butter(2, 2600, btype="low", fs=SR, output="sos")
left = sosfilt(sos, left)
right = sosfilt(sos, right)
peak = max(float(np.abs(left).max()), float(np.abs(right).max()))
fade = int(2.5 * SR)
shape = np.ones(total)
shape[:fade] = np.linspace(0, 1, fade)
shape[-fade:] *= np.linspace(1, 0, fade)
stereo = np.stack([left, right], axis=1) * (0.5 / peak) * shape[:, None]
pcm = (np.clip(stereo, -1, 1) * 32767).astype("<i2")
with wave.open(out, "wb") as handle:
    handle.setnchannels(2)
    handle.setsampwidth(2)
    handle.setframerate(SR)
    handle.writeframes(pcm[: int(seconds * SR)].tobytes())
print(f"wrote {out}: {seconds} s")
