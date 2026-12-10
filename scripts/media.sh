#!/usr/bin/env bash
# Makes freeze frames and preview loops for every video in media/raw/.
#
#   media/posters/<name>.webp          freeze frame (default at 1.5 s), max 1600 px wide
#   media/previews/<name>.mp4 / .webm  muted 6 s loop, 720p, aimed at under 3 MB each
#
# Then it prints each file's duration, size and orientation, ready to copy into videos.json.
#
# Needs ffmpeg:   brew install ffmpeg
# Run it from the portfolio folder:
#   bash scripts/media.sh                 # only files that don't have outputs yet
#   bash scripts/media.sh --force         # redo everything
#   POSTER_AT=3 LOOP_LEN=8 bash scripts/media.sh   # frame at 3 s, 8 s loops

set -euo pipefail

cd "$(dirname "$0")/.."
RAW="media/raw"; POSTERS="media/posters"; PREVIEWS="media/previews"
POSTER_AT="${POSTER_AT:-1.5}"     # seconds
LOOP_LEN="${LOOP_LEN:-6}"         # seconds (4-8 is the sweet spot)
MAX_MB="${MAX_MB:-3}"
FORCE=0; [[ "${1:-}" == "--force" ]] && FORCE=1

for tool in ffmpeg ffprobe; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "This needs $tool. Install it with:  brew install ffmpeg" >&2
    exit 1
  fi
done
mkdir -p "$POSTERS" "$PREVIEWS"

shopt -s nullglob nocaseglob
files=("$RAW"/*.{mp4,mov,m4v,webm,mkv,avi})
shopt -u nocaseglob
if [[ ${#files[@]} -eq 0 ]]; then
  echo "No videos in $RAW/ yet. Add some (named after their id in videos.json) and run this again."
  exit 0
fi

# Display size, after any phone rotation flag. Prints "W H".
display_size() {
  local w h rot
  w=$(ffprobe -v error -select_streams v:0 -show_entries stream=width -of csv=p=0 "$1" | head -n1)
  h=$(ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$1" | head -n1)
  # rotation lives in side data (new ffmpeg) or a "rotate" tag (old ffmpeg)
  rot=$(ffprobe -v error -select_streams v:0 -show_entries stream_side_data=rotation:stream_tags=rotate \
        -of default=nw=1:nk=1 "$1" 2>/dev/null | grep -Eo -- '-?[0-9]+' | head -n1 || true)
  rot=${rot:-0}; rot=${rot#-}
  if [[ "$rot" == "90" || "$rot" == "270" ]]; then echo "$h $w"; else echo "$w $h"; fi
}

fmt_time() { awk -v s="$1" 'BEGIN { s = int(s + 0.5); printf "%d:%02d", int(s / 60), s % 60 }'; }

# Encode the H.264 preview; if it comes out over MAX_MB, try again with a higher CRF.
encode_mp4() {
  local in="$1" out="$2" start="$3" scale="$4" crf
  for crf in 26 29 32 35; do
    ffmpeg -v error -y -ss "$start" -t "$LOOP_LEN" -i "$in" -an -vf "$scale,fps=30" \
      -c:v libx264 -preset slow -crf "$crf" -profile:v high -pix_fmt yuv420p -movflags +faststart "$out"
    (( $(wc -c < "$out") <= MAX_MB * 1024 * 1024 )) && return 0
  done
  echo "  note: $out is still over ${MAX_MB} MB; try a shorter LOOP_LEN" >&2
}

encode_webm() {
  local in="$1" out="$2" start="$3" scale="$4" crf
  for crf in 36 40 44; do
    ffmpeg -v error -y -ss "$start" -t "$LOOP_LEN" -i "$in" -an -vf "$scale,fps=30" \
      -c:v libvpx-vp9 -crf "$crf" -b:v 0 -row-mt 1 -deadline good -cpu-used 2 "$out"
    (( $(wc -c < "$out") <= MAX_MB * 1024 * 1024 )) && return 0
  done
  echo "  note: $out is still over ${MAX_MB} MB; try a shorter LOOP_LEN" >&2
}

printf '\n%-28s %-9s %-11s %s\n' "file" "runtime" "size" "orientation"
printf '%-28s %-9s %-11s %s\n' "----" "-------" "----" "-----------"
summary=()

for f in "${files[@]}"; do
  name=$(basename "$f"); id="${name%.*}"
  dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f" | head -n1)
  dur=${dur:-0}
  read -r W H <<<"$(display_size "$f")"
  if (( H > W )); then
    orient="vertical"; short=$W; scale="scale=720:-2"
  else
    orient="horizontal"; short=$H; scale="scale=-2:720"
  fi
  if (( short < 720 )); then scale="scale=trunc(iw/2)*2:trunc(ih/2)*2"; fi   # don't upscale small clips

  # poster: at POSTER_AT, or halfway through very short clips
  at=$(awk -v a="$POSTER_AT" -v d="$dur" 'BEGIN { if (d > 0 && a > d / 2) a = d / 2; printf "%.2f", a }')
  poster="$POSTERS/$id.webp"
  if [[ $FORCE == 1 || ! -f "$poster" ]]; then
    ffmpeg -v error -y -ss "$at" -i "$f" -frames:v 1 -vf "scale='min(1600,iw)':-2" -c:v libwebp -quality 82 "$poster"
  fi

  # preview loop: LOOP_LEN seconds starting ~20% in (from 0 for short clips)
  start=$(awk -v d="$dur" -v l="$LOOP_LEN" 'BEGIN { s = d * 0.2; if (s + l > d) s = d - l; if (s < 0) s = 0; printf "%.2f", s }')
  mp4="$PREVIEWS/$id.mp4"; webm="$PREVIEWS/$id.webm"
  if [[ $FORCE == 1 || ! -f "$mp4" ]]; then encode_mp4 "$f" "$mp4" "$start" "$scale"; fi
  if [[ $FORCE == 1 || ! -f "$webm" ]]; then encode_webm "$f" "$webm" "$start" "$scale"; fi

  printf '%-28s %-9s %-11s %s\n' "$name" "$(fmt_time "$dur")" "${W}x${H}" "$orient"
  summary+=("  \"$id\": \"runtime\": \"$(fmt_time "$dur")\", \"orientation\": \"$orient\", \"src\": \"$f\", \"preview\": \"$mp4\", \"poster\": \"$poster\"")
done

echo
echo "For videos.json (match each to the entry with that id):"
printf '%s\n' "${summary[@]}"
echo
echo "Posters are in $POSTERS/, preview loops in $PREVIEWS/."
