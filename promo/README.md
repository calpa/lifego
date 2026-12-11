# プロモーション動画の作り方

`lifego-promo.mp4`（57 秒、1920×1080、日本語ナレーションと字幕）を、動いている demo から作る手順です。
画面は本番の demo を実際に操作した録画で、字幕・ロゴ・音楽はあとから重ねています。

1. **ナレーション**：edge-tts（`ja-JP-NanamiNeural`）で `n1`〜`n6` の6文を読み上げ、`tts/` に入れる。文は `docs/copy-ja.md` の「ナレーション」の表。
2. **録画**：`record.js`（ブラウザツールから実行）。demo を 1440×810 で操作し、画面と操作の時刻を `frames/` と `frames.json` に残す。モデルの生成が遅い日は録り直す（失敗すると約20秒待って予約済みの世界線になる）。
3. **編集**：`assemble.py`。待ち時間を短く詰め、世界線が伸びるところ・その日の場面・未来の自分の返事を残す。字幕は Pillow で描いた PNG を重ねる（この環境の ffmpeg には libass がないため）。

```sh
uv run --with pillow --with numpy --with scipy python promo/assemble.py <作業フォルダ> lifego-promo.mp4
```

音楽（`bed.py`）は4つのコードを重ねた合成音で、著作権の心配はありません。
