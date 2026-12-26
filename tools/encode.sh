#!/bin/sh
# encode.sh <dir from capture.js>: docs/walk.mp4 and docs/compare.mp4 (reference clip | this demo, frame-locked), hardware H.264
set -e; cd "$(dirname "$0")/.."; V="-c:v h264_videotoolbox -pix_fmt yuv420p -movflags +faststart"
ffmpeg -v error -y -framerate 60 -i "$1/w%05d.jpg" $V -b:v 7000k docs/walk.mp4 &
ffmpeg -v error -y -ss 5.6667 -i docs/ref/heel.mp4 -framerate 60 -i "$1/c%05d.jpg" -filter_complex "[0]scale=960:540,setpts=PTS-STARTPTS[a];[1]scale=960:540[b];[a][b]hstack=shortest=1" -an -frames:v 136 $V -b:v 9000k docs/compare.mp4 & wait
