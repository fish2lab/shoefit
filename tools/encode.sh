#!/bin/sh
# encode.sh <dir>: hardware H.264 of whatever frames the capture scripts left there
#   n*  docs/scenes.mp4   w*  docs/walk.mp4     c*  docs/compare.mp4 (reference clip | this demo, frame-locked)     f*  docs/fit.mp4     r*  docs/wet.mp4
set -e; cd "$(dirname "$0")/.."; V="-c:v h264_videotoolbox -pix_fmt yuv420p -movflags +faststart"
one() { [ -f "$1/$2""00000.jpg" ] || return 0; ffmpeg -v error -y -framerate 60 -i "$1/$2%05d.jpg" $V -b:v "$4" "docs/$3.mp4"; }
one "$1" n scenes 9000k & one "$1" w walk 7000k & one "$1" f fit 6000k & one "$1" r wet 9000k &
[ ! -f "$1/c00000.jpg" ] || ffmpeg -v error -y -ss 5.6667 -i docs/ref/heel.mp4 -framerate 60 -i "$1/c%05d.jpg" -filter_complex "[0]scale=960:540,setpts=PTS-STARTPTS[a];[1]scale=960:540[b];[a][b]hstack=shortest=1" -an -frames:v 136 $V -b:v 9000k docs/compare.mp4 & wait
