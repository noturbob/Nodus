# Nodus • One tab

The [demo](../docs/assets/nodus.gif) reconstructs a Firefox session using original illustrations. It includes no live account data or third-party footage. See the [storyboard](STORYBOARD.md) and [six stills](storyboard.jpg).

## Rebuild the demo

From this directory, use Node.js 24+, npm, Python 3, Chrome and FFmpeg. The commands use a POSIX shell. The local dependency, generated audio and MP4 stay out of Git.

```sh
npm pack gsap@3.15.1 --silent
tar -xOf gsap-3.15.1.tgz package/dist/gsap.min.js > gsap.min.js
python3 sound.py
npx hyperframes@0.10.79 render . --fps 30 -o ../Nodus.mp4
```

To regenerate the README animation, run the following command. FFmpeg will ask before replacing an existing GIF.

```sh
ffmpeg -i ../Nodus.mp4 -filter_complex \
  'fps=12,scale=864:486:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle' \
  -loop 0 ../docs/assets/nodus.gif
```

The Manrope variable font ships under the included [OFL](OFL.txt). The mark comes from [the extension](../apps/extension/public/nodus.png). For the repository share image, see [social preview](../docs/release.md#repository-social-preview).
