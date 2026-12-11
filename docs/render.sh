#!/bin/sh
# 把 A4 與簡報印成 PDF。字型先下載到 docs/fonts/（不進 repo），轉成靜態字型，再用 Chrome 的 headless 列印。
# 需要：Google Chrome、uv（下載字型時另需 curl）。
set -eu
cd "$(dirname "$0")"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
mkdir -p fonts
[ -s fonts/NotoSansJP.ttf ] || curl -sSL -o fonts/NotoSansJP.ttf "https://github.com/google/fonts/raw/main/ofl/notosansjp/NotoSansJP%5Bwght%5D.ttf"
[ -s fonts/NotoSerifJP.ttf ] || curl -sSL -o fonts/NotoSerifJP.ttf "https://github.com/google/fonts/raw/main/ofl/notoserifjp/NotoSerifJP%5Bwght%5D.ttf"
# Chrome 不會把變數字型嵌進 PDF（會變成 Type3）：先轉成固定粗細的靜態字型，才會以 FontFile2 嵌入
static() {
  # 參數：來源的變數字型、粗細、輸出的靜態字型、字型全名
  # 第四個參數是字型全名，寫進 name 表（PDF 裡的字型名稱取自這裡，變數字型預設會留著 Thin 之類的名字）
  [ -s "fonts/$3" ] || uv run --with fonttools python - "$@" <<'PY' >/dev/null
import sys
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
src, wght, out, full = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
family, _, style = full.rpartition("-")
f = instancer.instantiateVariableFont(TTFont(f"fonts/{src}"), {"wght": wght})
for rec in f["name"].names:
    if rec.nameID in (1, 16): rec.string = family
    elif rec.nameID in (2, 17): rec.string = style
    elif rec.nameID == 4: rec.string = full
    elif rec.nameID == 6: rec.string = full.replace("-", "")
    elif rec.nameID in (21, 22): rec.string = family
f.save(f"fonts/{out}")
PY
}
static NotoSansJP.ttf 400 NotoSansJP-Regular.ttf NotoSansJP-Regular
static NotoSansJP.ttf 600 NotoSansJP-SemiBold.ttf NotoSansJP-SemiBold
static NotoSerifJP.ttf 600 NotoSerifJP-SemiBold.ttf NotoSerifJP-SemiBold
print() {
  # 第一個參數是輸出的 PDF，第二個是來源的 HTML
  "$CHROME" --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=4000 --print-to-pdf="$1" "file://$PWD/$2" 2>/dev/null
}
print "$PWD/a4.pdf" a4.html
print "$PWD/deck.pdf" deck.html
echo "wrote a4.pdf deck.pdf"
