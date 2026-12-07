#!/usr/bin/env bash
# Makes the DIU home banner in the sizes the page asks for (src/lib/heroImage.ts):
# AVIF (ffmpeg with libaom) and WebP (ImageMagick) at 640–1600 px wide.
#
# These files are served with a one-year immutable cache (scripts/build-vercel.mjs),
# so never overwrite them: to change the photo, bump VERSION, run this, update
# HERO_VERSION in src/lib/heroImage.ts and the preload in index.html, and delete the
# old files.
#
# usage: scripts/make-hero-images.sh [source.jpg]
set -euo pipefail
SRC=${1:-public/brand/diu-campus-banner.jpg}
VERSION=v1
OUT=public/brand/hero
mkdir -p "$OUT"
for w in 640 828 1080 1280 1600; do
  ffmpeg -loglevel error -y -i "$SRC" -vf "scale=$w:-2:flags=lanczos" \
    -c:v libaom-av1 -still-picture 1 -crf 32 -b:v 0 -cpu-used 4 -pix_fmt yuv420p \
    "$OUT/diu-campus-$VERSION-$w.avif"
  convert "$SRC" -resize "${w}x" -strip -quality 72 -define webp:method=6 \
    "$OUT/diu-campus-$VERSION-$w.webp"
done
ls -l "$OUT"
