#!/bin/bash
# 用法: ./to-webp-b64.sh <png檔> [長邊px] [品質]
# 輸出: data URI 到 stdout，並在 stderr 報告位元組數
set -euo pipefail
src="$1"; maxdim="${2:-1400}"; q="${3:-72}"
tmp="$(mktemp -t webp).webp"
cwebp -quiet -q "$q" -resize "$maxdim" 0 "$src" -o "$tmp"
bytes=$(wc -c < "$tmp" | tr -d ' ')
printf 'data:image/webp;base64,'
base64 < "$tmp" | tr -d '\n'
printf '\n'
echo "  ${src##*/} -> ${bytes} bytes (base64 約 $((bytes*4/3)))" >&2
rm -f "$tmp"
