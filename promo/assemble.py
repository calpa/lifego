# 把錄好的畫面剪成 60 秒以內的宣傳影片：畫面（frames/ + frames.json）、旁白（tts/）、音樂床、字幕。
# 這台的 ffmpeg 沒有 libass 跟 drawtext，所以字幕跟標題先用 Pillow 畫成透明的 PNG，再用 overlay 疊上去。
#   uv run --with pillow --with numpy --with scipy python promo/assemble.py <工作資料夾> <輸出 mp4>
# 工作資料夾裡要有：frames/、frames.json（record.js 產的）、tts/n1..n6.mp3、fonts/。
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

WORK = Path(sys.argv[1])
OUT = Path(sys.argv[2])
FPS = 60
W, H = 1920, 1080
HERE = Path(__file__).resolve().parent


def run(*args: str) -> None:
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def font(name: str, size: int, weight: int = 400) -> ImageFont.FreeTypeFont:
    """兩個字型都是變數字型（預設 400）：粗細在這裡設"""
    face = ImageFont.truetype(str(WORK / "fonts" / name), size)
    face.set_variation_by_axes([weight])
    return face


# ── 1. 畫面收成一支影片：每一張畫面停到下一張出現為止 ────────────────────────────
data = json.loads((WORK / "frames.json").read_text())
frames, marks_list = data["frames"], data["marks"]
first = frames[0]["ts"]
at = {mark["name"]: mark["ts"] - first for mark in marks_list}
last = frames[-1]["ts"] - first
with (WORK / "list.txt").open("w") as handle:
    for index, frame in enumerate(frames):
        nxt = frames[index + 1]["ts"] if index + 1 < len(frames) else frame["ts"] + 0.05
        handle.write(f"file '{frame['file']}'\nduration {nxt - frame['ts']:.4f}\n")
    handle.write(f"file '{frames[-1]['file']}'\n")
run("-f", "concat", "-safe", "0", "-i", str(WORK / "list.txt"), "-vf", f"fps={FPS},format=yuv420p", "-c:v", "libx264", "-crf", "15", "-preset", "veryfast", str(WORK / "base.mp4"))

# ── 2. 剪接表：每一段（來源起點、來源長度、速度）跟它自己的長度有關 ─────────────
# 速度 < 1 是慢放。段落的先後照實際操作的順序，等模型的那 20 秒只留 1.2 秒。
opened, sweep, scene, chat, reply1, reply2 = (at[k] for k in ("opened", "sweep-done", "scene-open", "chat-open", "reply1-done", "reply2-done"))
PLAN = [
    # (來源起點, 來源長度, 速度)
    (0.18, at["home-filled"] - 0.17 - 0.18, 0.655),  # 首頁：選決定、開始打字
    (at["home-filled"] - 0.17, at["open-click"] + 0.13 - (at["home-filled"] - 0.17), 0.52),  # 打完字、按鈕亮、按下去
    (at["open-click"] + 0.13, 1.20, 1.0),  # 等模型（脈衝）
    (opened - 0.02, 3.40, 1.0),  # 世界線伸出來
    (opened + 3.38, sweep - (opened + 3.38), 0.58),  # 鏡頭跟著滑鼠掃過去
    (sweep, scene - sweep, 0.694),  # 指到光點、按下去
    (scene, 3.44, 1.0),  # 那一天
    (scene + 3.88, chat - 0.47 - (scene + 3.88), 1.0),  # 關掉、按「未来の自分と話す」
    (chat - 0.47, reply1 + 0.02 - (chat - 0.47), 1.263),  # 未來的自己在打字
    (reply1 + 0.02, 2.00, 1.0),  # 問「いま、幸せ？」
    (reply1 + 2.02, reply2 + 0.02 - (reply1 + 2.02), 1.787),  # 第二句
    (reply2 + 0.02, last - (reply2 + 0.02), 1.0),  # 停在最後一句（後面補凍結）
]
lengths = [round(dur / speed, 2) for _, dur, speed in PLAN]
lengths[-1] += 2.90  # 最後一段凍結 2.9 秒，給結尾的字
assert all(dur > 0 for _, dur, _ in PLAN), [round(d, 2) for _, d, _ in PLAN]
inputs: list[str] = []
filters: list[str] = []
for index, ((start, dur, speed), out_len) in enumerate(zip(PLAN, lengths)):
    inputs += ["-ss", f"{start:.3f}", "-t", f"{dur + 0.05:.3f}", "-i", str(WORK / "base.mp4")]
    pad = "tpad=stop_mode=clone:stop_duration=3," if index == len(PLAN) - 1 else ""
    filters.append(f"[{index}:v]{pad}setpts=(PTS-STARTPTS)/{speed},fps={FPS},scale={W}:{H}:flags=lanczos,setsar=1,trim=duration={out_len:.3f},setpts=PTS-STARTPTS[v{index}]")
filters.append("".join(f"[v{i}]" for i in range(len(PLAN))) + f"concat=n={len(PLAN)}:v=1:a=0[out]")
run(*inputs, "-filter_complex", ";".join(filters), "-map", "[out]", "-an", "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", "-pix_fmt", "yuv420p", str(WORK / "silent.mp4"))
starts = [0.0]
for length in lengths[:-1]:
    starts.append(starts[-1] + length)
total = round(starts[-1] + lengths[-1], 2)
assert total <= 60.0, total
print("segments:", [round(x, 2) for x in lengths], "total", total)

# ── 3. 音樂床 ──────────────────────────────────────────────────────────────────
run_scipy = ["uv", "run", "--with", "numpy", "--with", "scipy", "python", str(HERE / "bed.py"), f"{total:.2f}", str(WORK / "bed.wav")]
subprocess.run(run_scipy, check=True)

# ── 4. 旁白：每一段的開頭比畫面晚 0.3 秒 ───────────────────────────────────────
VOICE = ["n1", "n2", "n3", "n4", "n5", "n6"]
# 畫面的六幕：首頁、按下去、世界線到那一天、未來的自己在打字、第二句、停在最後一句。
# 每一幕可能有好幾段，這裡記每一幕是第幾段開始。
ACTS = [0, 1, 2, 7, 10, 11]
voice_at = {name: starts[ACTS[i]] + (0.55 if name == "n6" else 0.30) for i, name in enumerate(VOICE)}


# ── 5. 字卡：字幕（一句一張）、開頭的字標、結尾卡 ───────────────────────────────
# (旁白, 開始, 結束) 的時間是對旁白檔量的（silencedetect），換成影片的時間
LINES = [
    ("n1", 0.24, 4.22, "あなたは、あの時、別の選択をしていましたか。"),
    ("n2", 0.25, 6.10, "LifeGo。選ばなかった人生を、AIで体験するサービスです。"),
    ("n3", 0.24, 5.47, "今悩んでいる決断を伝えると、AIが3つの世界線をひらきます。"),
    ("n3", 6.49, 9.33, "1年後、10年後、20年後。"),
    ("n3", 10.37, 14.19, "光の点には、その年のある一日が入っています。"),
    ("n4", 0.25, 5.58, "そして、選んだ世界線の「未来の自分」と話せます。"),
    ("n4", 5.58, 7.43, "正解は教えてくれません。"),
    ("n4", 8.48, 12.56, "それでも、その人生の重さが、初めてわかります。"),
    ("n5", 0.26, 3.20, "世界線をひらくのは、約20秒。"),
    ("n5", 4.26, 7.42, "やり直せない人生を、先に体験する。"),
]
cards = WORK / "cards"
cards.mkdir(exist_ok=True)


def spaced(text: str, face: ImageFont.FreeTypeFont, gap: int) -> Image.Image:
    widths = [face.getbbox(char)[2] for char in text]
    image = Image.new("RGBA", (sum(widths) + gap * (len(text) - 1), face.size + 40), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    x = 0
    for char, width in zip(text, widths):
        draw.text((x, 0), char, font=face, fill=(255, 255, 255, 255))
        x += width + gap
    return image


overlays: list[tuple[Path, float, float, tuple[int, int] | None]] = []
caption = font("NotoSansJP.ttf", 46, 700)
for index, (name, begin, end, text) in enumerate(LINES):
    face_box = caption.getbbox(text)
    image = Image.new("RGBA", (face_box[2] + 48, face_box[3] + 34), (0, 0, 0, 0))
    ImageDraw.Draw(image).text((24 - face_box[0], 12 - face_box[1]), text, font=caption, fill=(255, 255, 255, 255), stroke_width=5, stroke_fill=(6, 6, 14, 175))
    path = cards / f"cap{index:02d}.png"
    image.save(path)
    overlays.append((path, voice_at[name] + begin, voice_at[name] + end + 0.4, ((W - image.width) // 2, H - 62 - image.height)))

mark = spaced("LIFEGO", font("NotoSerifJP.ttf", 92, 600), 22)
mark.save(cards / "mark.png")
# 字標後面把畫面壓暗（先疊壓暗、再疊字標，字標才不會跟著變暗）：首頁自己的標題跟字標會撞在一起
dim = Image.new("RGBA", (W, H), (4, 4, 10, 175))
dim.save(cards / "dim.png")
overlays.append((cards / "dim.png", starts[1] + 0.20, starts[1] + 6.30, (0, 0)))
overlays.append((cards / "mark.png", starts[1] + 0.50, starts[1] + 6.00, ((W - mark.width) // 2, 400)))

endcard = Image.new("RGBA", (W, H), (0, 0, 0, 0))
big = spaced("LIFEGO", font("NotoSerifJP.ttf", 150, 600), 34)
endcard.alpha_composite(big, ((W - big.width) // 2, 392))
draw = ImageDraw.Draw(endcard)
draw.text((W / 2, 612), "選ばなかった人生を、AIで体験する。", font=font("NotoSerifJP.ttf", 54, 500), fill=(255, 255, 255, 255), anchor="mm")
draw.text((W / 2, 690), "lifego.calpa.workers.dev", font=font("NotoSansJP.ttf", 34, 500), fill=(191, 208, 255, 255), anchor="mm")
draw.text((W / 2, 790), "※ LifeGoが描く未来は、AIが生成したフィクションです。未来の予言ではありません。", font=font("NotoSansJP.ttf", 26, 400), fill=(196, 202, 224, 235), anchor="mm")
endcard.save(cards / "endcard.png")
# 畫面下面一條漸層：字幕后面本來是 app 的輸入列，壓暗以後字幕才乾淨
alphas = np.repeat(np.array([int(215 * (row / 299) ** 1.5) for row in range(300)], dtype=np.uint8)[:, None], W, axis=1)
plate = Image.new("RGBA", (W, 300), (0, 0, 0, 0))
plate.putalpha(Image.fromarray(alphas))
plate.save(cards / "plate.png")
# 首頁那兩段不疊：按鈕就在畫面最下面，壓暗會看不到按下去的那一下
overlays.append((cards / "plate.png", starts[ACTS[2]] - 0.2, total, (0, H - 300)))
fade_out_at = starts[ACTS[5]] + 1.10
overlays.append((cards / "endcard.png", fade_out_at + 1.10, total, (0, 0)))

# ── 6. 旁白＋音樂床：旁白講話的時候音樂自動小聲 ───────────────────────────────────
mix_in: list[str] = []
mix: list[str] = []
for index, name in enumerate(VOICE):
    mix_in += ["-i", str(WORK / "tts" / f"{name}.mp3")]
    mix.append(f"[{index}:a]aresample=48000,adelay={int(voice_at[name] * 1000)}|{int(voice_at[name] * 1000)}[a{index}]")
mix.append("".join(f"[a{i}]" for i in range(len(VOICE))) + f"amix=inputs={len(VOICE)}:normalize=0,highpass=f=90,loudnorm=I=-17:TP=-1.5:LRA=7[voice]")
mix.append(f"[{len(VOICE)}:a]aresample=48000,volume=0.34[bed]")
# 旁白唸完以後音樂床要繼續：sidechain 的來源補滿到全長（不然會跟著旁白一起結束）
mix.append("[voice]asplit=2[v_mix][v_trig]")
mix.append("[v_trig]apad=whole_dur=%.3f[trigger]" % total)
mix.append("[bed][trigger]sidechaincompress=threshold=0.03:ratio=6:attack=25:release=420[duck]")
mix.append("[v_mix][duck]amix=inputs=2:normalize=0,alimiter=limit=0.95,loudnorm=I=-15:TP=-1.0:LRA=9[audio]")
run(*mix_in, "-i", str(WORK / "bed.wav"), "-filter_complex", ";".join(mix), "-map", "[audio]", "-t", f"{total:.3f}", "-c:a", "aac", "-b:a", "192k", "-ac", "2", str(WORK / "mix.m4a"))

# ── 7. 最後一支：疊上字卡、結尾淡出、配上聲音 ───────────────────────────────────
final_in = ["-i", str(WORK / "silent.mp4"), "-i", str(WORK / "mix.m4a")]
final: list[str] = ["[0:v]fade=t=out:st=%.3f:d=1.0[base0]" % fade_out_at]
current = "base0"
for index, (path, begin, end, pos) in enumerate(overlays):
    duration = end - begin
    fade = min(0.25, duration / 3)
    final_in += ["-loop", "1", "-t", f"{duration:.3f}", "-i", str(path)]
    final.append(f"[{index + 2}:v]format=rgba,fade=t=in:st=0:d={fade:.3f}:alpha=1,fade=t=out:st={duration - fade:.3f}:d={fade:.3f}:alpha=1,setpts=PTS+{begin:.3f}/TB[c{index}]")
    x, y = pos if pos else ("(main_w-overlay_w)/2", "(main_h-overlay_h)/2")
    final.append(f"[{current}][c{index}]overlay={x}:{y}:eof_action=pass[o{index}]")
    current = f"o{index}"
run(*final_in, "-filter_complex", ";".join(final), "-map", f"[{current}]", "-map", "1:a", "-t", f"{total:.3f}", "-c:v", "libx264", "-crf", "17", "-preset", "slow", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(OUT))
print(f"wrote {OUT}: {total} s")
