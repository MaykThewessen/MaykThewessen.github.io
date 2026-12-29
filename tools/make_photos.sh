#!/bin/bash
# Make every width of a photograph for photography.html from its original.
#
#   brew install imagemagick libavif webp
#   tools/make_photos.sh original.jpg dettifoss
#
# Writes assets/img/photos/<name>_<width>.avif and .webp, in sRGB and without
# metadata (drone photographs carry their GPS position), and prints the srcset
# for the page. It never enlarges: the widest version is at most the original.

set -euo pipefail
original=$1 name=$2
folder="$(dirname "$0")/../assets/img/photos"
widest=3840 # a full window on a 16 inch MacBook Pro takes 3456 pixels
webp_widest=1920 # WebP is only for browsers without AVIF
srgb="/System/Library/ColorSync/Profiles/sRGB Profile.icc"

work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
magick "$original" -auto-orient -profile "$srgb" -strip -depth 8 "$work/full.png"
top=$(magick identify -format '%w' "$work/full.png")
top=$((top < widest ? top : widest))
widths=()
for width in 640 1280 1920 2560; do [ "$width" -lt "$top" ] && widths+=("$width"); done
widths+=("$top")

mkdir "$work/done"
jobs=()
for width in "${widths[@]}"; do
  (
    set -e
    magick "$work/full.png" -filter Lanczos -resize "${width}x" "$work/$width.png"
    avifenc -q 58 -s 4 -j 4 -y 420 "$work/$width.png" "$work/done/${name}_$width.avif" > /dev/null
    [ "$width" -gt "$webp_widest" ] || cwebp -quiet -q 82 "$work/$width.png" -o "$work/done/${name}_$width.webp"
  ) &
  jobs+=($!)
done
for job in "${jobs[@]}"; do wait "$job"; done

# Everything worked: only now replace the present files.
rm -f "$folder/${name}"_[0-9]*.avif "$folder/${name}"_[0-9]*.webp
mv "$work/done"/* "$folder/"
for type in avif webp; do
  for width in "${widths[@]}"; do
    file="${name}_$width.$type"
    [ -f "$folder/$file" ] && printf 'assets/img/photos/%s %sw, ' "$file" "$width"
  done
  echo
done
magick identify -format 'width="%w" height="%h"\n' "$folder/${name}_$((top < 1280 ? top : 1280)).webp"
