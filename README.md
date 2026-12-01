# Hand Assembly

Take realistic 3D objects apart and put them back together with your bare hands in the air — only a laptop camera needed.

**Try it:** https://manuk2000.github.io/hand-assembly/ (allow the camera, press **H** for help)

| Gesture | Action |
|---|---|
| Pinch empty space + move | Rotate |
| Pinch with both hands, spread | Zoom |
| Pinch a part, move, release | Grab and place — it snaps in near its spot |
| Open palm, hold still | Explode |
| Fist, hold | Collapse |

Mouse works too: drag, wheel, **E** explode, **C** collapse, **R** reset view.

## Run locally
```bash
npm install
npm run dev        # http://localhost:5173
```
Models are not in this branch (put GLBs under `public/models/<NN-name>/` and run `npm run manifest`); the live site's models are on the `gh-pages` branch.

Built with three.js and MediaPipe Hand Landmarker. 3D models: see [CREDITS.md](CREDITS.md).
