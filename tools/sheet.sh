#!/bin/sh
# Shoots several chapters, three browsers at a time. Fails if any shot fails. Usage: tools/sheet.sh <out_dir> <WxH> shot shot ...
out=$1; size=$2; shift 2; dir=$(dirname "$0"); rm -f "$out"/sheet-*.jpg
i=0; pids=; bad=0
collect() { for p in $pids; do wait "$p" || bad=1; done; pids=; }
for s in "$@"; do i=$((i+1)); node "$dir/shoot.mjs" "${URL:-http://localhost:5199/}" "$out" "$size" "$s" & pids="$pids $!"; [ $((i % 3)) -eq 0 ] && collect; done
collect; exit $bad
