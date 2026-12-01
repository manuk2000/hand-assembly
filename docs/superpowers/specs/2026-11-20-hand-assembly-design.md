# Hand Assembly — Design (v1)

Decided with the user on 2026-11-20.

## What it is
A browser app on the Mac. The laptop webcam tracks the user's hands; the user takes a
realistic 3D model apart and puts it back together with hand gestures in the air.

## Device (v1)
Mac + built-in webcam, in a desktop browser (Chrome/Safari), served from localhost.

## Models
The 9 GLB files in `~/IdeaProjects/3d-models/*/model*.glb` (25–231 separate mesh parts each).

## v1 must do (all four)
1. **Rotate & zoom** the model with hands.
2. **Explode / collapse**: a held gesture pulls all parts apart; another brings them back.
3. **Pinch-grab single parts**: pinch a part, move it, release it.
4. **Assemble with snapping**: a part released near its correct place snaps in; progress shown as `placed/total`.

## Later (not v1)
- Guided assembly mode (highlight next part and its target).
- Part names & info on point/hold.
- Add your own models (drop any GLB in).

## Not planned
VR headset / Vision Pro versions.
