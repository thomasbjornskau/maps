#!/usr/bin/env bash
# Rasteriserer rutene fra build/anim.mjs og setter sammen filmen (1080x1350, 4:5).
#
# Én mp4 per scene med samme størrelse, bilderate og innstillinger, skjøtt med
# ffmpegs concat og -c copy. Da kodes ingenting to ganger.
set -euo pipefail

RUTER=/tmp/srfilm
UT=${1:-build/storbyregion-film.mp4}
FPS=30
JOBBER=$(nproc)

cd "$(dirname "$0")/.."

for scene in $(cat "$RUTER/scener.txt"); do
  mappe="$RUTER/$scene"
  echo "rasteriserer $scene ($(ls "$mappe"/*.svg | wc -l) ruter, $JOBBER parallelt) …"
  ls "$mappe"/*.svg | xargs -P "$JOBBER" -I{} sh -c 'rsvg-convert -w 1080 "$1" -o "${1%.svg}.png"' _ {}
  # Midlertidig navn som ender på .mp4; døpes om først når ffmpeg gikk bra,
  # slik at en avbrutt kjøring ikke etterlater en kort fil som likevel spilles.
  tmp="$RUTER/$scene.delvis.mp4"
  ffmpeg -y -loglevel error -framerate $FPS -i "$mappe/%04d.png" \
    -vf format=yuv420p -c:v libx264 -crf 18 -preset veryfast -pix_fmt yuv420p "$tmp"
  mv "$tmp" "$RUTER/$scene.mp4"
  rm -f "$mappe"/*.png
done

: > "$RUTER/liste.txt"
for scene in $(cat "$RUTER/scener.txt"); do
  echo "file '$RUTER/$scene.mp4'" >> "$RUTER/liste.txt"
done

mkdir -p "$(dirname "$UT")"
tmp="${UT%.mp4}.delvis.mp4"
ffmpeg -y -loglevel error -f concat -safe 0 -i "$RUTER/liste.txt" -c copy "$tmp"
mv "$tmp" "$UT"

echo
ffprobe -v error -select_streams v:0 \
  -show_entries stream=width,height,r_frame_rate,nb_frames \
  -show_entries format=duration,size -of default=noprint_wrappers=1 "$UT"
