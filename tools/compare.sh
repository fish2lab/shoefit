#!/bin/sh
# compare.sh <dir from compare.js> <out.jpg>: reference left, ours right, same gait phase
set -e; cd "$(dirname "$0")/.."; T=$(mktemp -d); i=0; IN=""; SEL=""; FC=""
for f in "$1"/*.jpg; do n=$(basename "$f" .jpg | sed 's/^0*//'); SEL="$SEL+eq(n\,$((n-1)))"; done
ffmpeg -v error -y -i docs/ref/heel.mp4 -vf "select=${SEL#+},scale=960:540" -fps_mode passthrough "$T/r%02d.png"
for f in "$1"/*.jpg; do i=$((i+1)); k=$(printf %02d $i); ffmpeg -v error -y -i "$T/r$k.png" -i "$f" -filter_complex "[1]scale=960:540[b];[0][b]hstack" "$T/p$k.png"; done
ffmpeg -v error -y -i "$T/p%02d.png" -vf "tile=2x$(((i+1)/2)):padding=6" -frames:v 1 -q:v 3 "$2"; rm -r "$T"
