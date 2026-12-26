#!/bin/sh
# frames from capture.js -> docs/gait.jpg, docs/walk.mp4 (hardware H.264 on macOS)
cd "$(dirname "$0")/.." && ffmpeg -v error -y -i node_modules/.capture/g%d.jpg -vf "scale=640:-1,tile=4x2" -frames:v 1 -q:v 3 docs/gait.jpg && ffmpeg -v error -y -framerate 30 -i node_modules/.capture/%05d.jpg -c:v h264_videotoolbox -b:v 6800k -pix_fmt yuv420p -movflags +faststart docs/walk.mp4 && rm -r node_modules/.capture
