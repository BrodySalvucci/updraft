# Updraft, the animated films

There are two cuts.

- **Demo**, 29 seconds, upbeat: `demo/out/updraft-demo.mp4`, with `demo/out/poster.png`. One take that chases Updraft's cursor, cut to 120 bpm. Rebuild with `demo/build.sh` (about 3 minutes). Its sources mirror the table below, inside `demo/src/`.
- **The calm film**, 64 seconds, described below.

## The calm film

64 seconds, 1920 x 1080, 60 fps. Speech is only warm air, and warm air rises. Updraft does the lifting; you hold the string. One kite string runs from the first request to the end card.

- `out/updraft-animated.mp4`: the film
- `out/poster.png`: the poster

## Rebuild

```bash
./build.sh
```

Takes 2 to 7 minutes, nearly all of it drawing frames. It needs ffmpeg, node 22, Google Chrome and Xcode's Swift, and installs nothing. Use `./build.sh sound` to remake only the soundtrack and keep the rendered picture.

| File | What it holds |
|:--|:--|
| `src/cues.json` | Every time in the film, shared by picture and sound. Change it here, then rebuild both. |
| `src/strings.json` | Every word on screen |
| `src/stage.js` | The picture. `seek(t)` draws any moment, with no memory of the last |
| `src/sound.mjs` | The score and sound effects, synthesised in code |
| `src/outlines.swift` | Turns the words and the app's arch into shapes |
| `src/render.mjs` | Draws stills, contact sheets or the whole film in headless Chrome |
| `audio/` | Spoken lines, made with `Updraft --speak` (`am_michael` asks, `af_heart` answers) |

To look at single moments: `node src/render.mjs stills 13.9 29.9`, which saves to `work/stills`. `work/` is scratch and safe to delete.

If you re-record a line, update its word times in `cues.json`. They were marked by eye from spectrograms. `src/levels.json` holds each line's loudness, which moves the arch.

Updraft is an independent project. Not made or endorsed by Anthropic.
