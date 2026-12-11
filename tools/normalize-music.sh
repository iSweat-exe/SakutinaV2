#!/usr/bin/env bash
# Normalises background tracks to the same loudness (EBU R128, two passes) and writes them as 128 kbps MP3 into
# apps/activity/src/shared/audio/tracks/. Usage: tools/normalize-music.sh <name>=<source file> ...
# Why -18 LUFS: the music sits under the effects, and the player volume only ever lowers it, so it needs headroom.
set -euo pipefail

TARGET_I=-18
TARGET_TP=-1.5
TARGET_LRA=11
OUT="$(dirname "$0")/../apps/activity/src/shared/audio/tracks"

mkdir -p "$OUT"

for pair in "$@"; do
  name="${pair%%=*}"
  src="${pair#*=}"
  stats="$(ffmpeg -nostats -hide_banner -i "$src" -af "loudnorm=I=$TARGET_I:TP=$TARGET_TP:LRA=$TARGET_LRA:print_format=json" -f null - 2>&1 | sed -n '/^{/,/^}/p')"
  field() { echo "$stats" | grep "\"$1\"" | sed 's/.*: "\(.*\)".*/\1/'; }

  ffmpeg -y -nostats -loglevel error -i "$src" \
    -af "loudnorm=I=$TARGET_I:TP=$TARGET_TP:LRA=$TARGET_LRA:measured_I=$(field input_i):measured_TP=$(field input_tp):measured_LRA=$(field input_lra):measured_thresh=$(field input_thresh):offset=$(field target_offset):linear=true" \
    -ar 44100 -ac 2 -map_metadata -1 -c:a libmp3lame -b:a 128k "$OUT/$name.mp3"
  echo "$name ok"
done
