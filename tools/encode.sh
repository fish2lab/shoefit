#!/bin/sh
# frames from capture.js -> docs/walk.mp4 (hardware H.264 on macOS)
cd "$(dirname "$0")/.." && ffmpeg -v error -y -framerate 30 -i node_modules/.capture/%05d.jpg -c:v h264_videotoolbox -b:v 3500k -pix_fmt yuv420p -movflags +faststart docs/walk.mp4 && rm -r node_modules/.capture
