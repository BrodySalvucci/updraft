#!/bin/bash
# Rebuilds the 29-second demo cut. Pass "sound" to keep the rendered picture.
set -e; cd "$(dirname "$0")"; mkdir -p work out
swiftc -O ../src/outlines.swift -o work/outlines && work/outlines src/strings.json src/outlines.json > /dev/null
node src/sound.mjs
[ "$1" = "sound" ] || node src/render.mjs film 8
ffmpeg -v error -y -i work/picture.mkv -i work/mix.wav -map 0:v -map 1:a \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 15 -profile:v high -r 60 -g 120 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -c:a aac -b:a 256k -ar 48000 -ac 2 -t 29 -movflags +faststart out/updraft-demo.mp4
node src/render.mjs poster
[ -d ../../assets ] && node src/render.mjs art ../../assets   # the project page pictures
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,pix_fmt,channels,sample_rate:format=duration,size -of default=nw=1 out/updraft-demo.mp4
