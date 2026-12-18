#!/bin/bash
# Rebuilds the film from source. About 7 minutes, nearly all of it drawing frames.
set -e; cd "$(dirname "$0")"; mkdir -p work out
swiftc -O src/outlines.swift -o work/outlines && work/outlines src/strings.json src/outlines.json > /dev/null   # type and arch shapes
node src/sound.mjs                       # work/mix.wav
[ "$1" = "sound" ] || node src/render.mjs film 8   # work/picture.mkv, lossless
ffmpeg -v error -y -i work/picture.mkv -i work/mix.wav -map 0:v -map 1:a \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 15 -profile:v high -r 60 -g 120 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -c:a aac -b:a 256k -ar 48000 -ac 2 -t 64 -movflags +faststart out/updraft-animated.mp4
node src/render.mjs poster
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,pix_fmt,channels,sample_rate:format=duration,size,bit_rate -of default=nw=1 out/updraft-animated.mp4
