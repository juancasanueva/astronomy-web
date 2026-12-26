#!/bin/sh
# Shoots several chapters in parallel browsers and joins them. Usage: tools/sheet.sh <out_dir> <WxH> shot shot ...
out=$1; size=$2; shift 2; dir=$(dirname "$0"); rm -f "$out"/sheet-*.jpg
i=0; for s in "$@"; do i=$((i+1)); node "$dir/shoot.mjs" "${URL:-http://localhost:5199/}" "$out" "$size" "$s" & [ $((i % 3)) -eq 0 ] && wait; done; wait
