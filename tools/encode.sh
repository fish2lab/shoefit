#!/bin/sh
# encode.sh <frames> [walk compare | fit wet | scenes | film <audio> <output.mp4>]
exec node "$(dirname "$0")/encode.mjs" "$@"
