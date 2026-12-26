#!/bin/sh
# Joins the rendered pieces, adds the sound and writes the finished films.
#   sh finish.sh <folder with the pieces> [soundtrack.wav]
set -e
here=$(cd "$(dirname "$0")" && pwd)
pieces=$1
sound=${2:-$here/sound/out/master.wav}
tmp=$(mktemp -d)

# two passes, so the sharp quiet shots and the snowy ones each get the bits they need
encode() { # size, bitrate, peak, output
  filter="scale=$1:-2:flags=lanczos,setsar=1,format=yuv420p"
  common="-c:v libx264 -preset slow -profile:v high -b:v $2 -maxrate $3 -bufsize $3 -g 48 -bf 3 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv"
  ffmpeg -v error -y -f concat -safe 0 -i "$pieces/list.txt" -vf "$filter" $common -pass 1 -passlogfile "$tmp/$1" -an -f null -
  ffmpeg -v error -y -f concat -safe 0 -i "$pieces/list.txt" -i "$sound" -map 0:v -map 1:a -vf "$filter" $common -pass 2 -passlogfile "$tmp/$1" \
    -c:a aac_at -b:a 320k -shortest -movflags +faststart -metadata title="Losing Move" "$4"
}

encode 1920 14M 28M "$here/losing-move-1080p.mp4" &
encode 3840 42M 80M "$here/losing-move.mp4"
wait
ls -la "$here"/losing-move*.mp4
