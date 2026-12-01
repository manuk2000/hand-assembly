# Hand Assembly v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser app where the Mac webcam tracks your hands and you rotate, zoom, explode, grab and re-assemble a realistic 3D model with gestures.

**Architecture:** Webcam frames go to MediaPipe HandLandmarker → pure gesture code turns 21 landmarks per hand into `GestureEvent`s → an interaction controller applies them to a three.js scene (rotate/zoom model, drag parts, explode, snap). Gesture, explode and snap logic is pure TypeScript with unit tests in Vitest's node environment; camera, WebGL and DOM code are thin wrappers verified in the browser. A mouse/keyboard fallback emits the same events, so every feature works without a camera.

**Tech Stack:** see **Technologies** below.

**Spec:** `docs/superpowers/specs/2026-11-20-hand-assembly-design.md`

## Technologies

| Need | Technology (pinned) | Why / how it is used |
|---|---|---|
| Dev server + bundler | **Vite 5.4.21** | Serves `http://localhost:5173` (camera requires localhost or https), hot reload, serves `public/models` |
| Language | **TypeScript 5.6.3** | Typed interfaces between tasks; `strict: true` |
| Unit tests | **Vitest 2.1.9** (node environment) | Pure logic only (gestures, explode, snap, parts, manifest). Vitest 2.x pairs with Vite 5 |
| 3D rendering | **three 0.169.0** + **@types/three 0.169.0** | `WebGLRenderer`, `PerspectiveCamera`, `Raycaster`; loader import path `three/addons/loaders/GLTFLoader.js` |
| Model format | **GLB (glTF 2.0)** | The 9 models use only material extensions (clearcoat, transmission, specular, emissive_strength, texture_transform), all built into GLTFLoader. No Draco/Meshopt/KTX2 compression → no extra decoders (checked `extensionsUsed` of all 9) |
| Hand tracking | **@mediapipe/tasks-vision 0.10.14** `HandLandmarker` | 21 landmarks per hand, 2 hands, VIDEO mode, GPU delegate with CPU fallback. WASM: `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm`; model: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task` (both verified HTTP 200) |
| Gesture recognition | **Own code** (no ML) | Rules on landmark geometry: pinch ratio with hysteresis, open palm, fist, hold timers, One-Euro smoothing |
| Exploded view / assembly | **Own code** on three.js | Parts re-parented under one pivot; explode offsets, screen-parallel snapping |

Hardware: Mac built-in webcam, desktop Chrome (primary) or Safari.

## Global Constraints

- Project root `~/IdeaProjects/hand-assembly`, its own git repo (never commit to the `~/IdeaProjects` repo). Local commits only, never push. No `Co-Authored-By` trailer.
- `npm` cache under `~/.npm` has root-owned files: run npm with `npm_config_cache=$TMPDIR/npmc` if it fails with EPERM.
- `public/models` is a symlink to `../../3d-models` and is git-ignored; `vite.config.ts` sets `build.copyPublicDir: false` (production build is not a goal).
- **Coordinate space rule:** every part is a direct child of `LoadedModel.root` (a pivot Group whose origin is the model's bounding-sphere center, scale 1). `homePosition`, `homeCenter`, explode offsets, drag targets and snap distances are all in **root-local** space.
- Parts move by translation only in v1; orientation stays the home orientation.
- GLB animations are ignored (no `AnimationMixer`); the loaded rest pose is the assembled "home" pose.
- **Hands are identified by slot (`'A' | 'B'`), never by MediaPipe's Left/Right label.** Landmarks are mirrored once at the tracker boundary (`x' = 1 - x`) so they match the mirrored preview.
- Constants (all in `src/gestures/constants.ts` or `src/interaction/constants.ts`, exact values):
  `PINCH_START = 0.30`, `PINCH_END = 0.45` (ratio = thumb-tip↔index-tip / wrist↔middle-MCP, x scaled by aspect), `PINCH_DEBOUNCE_FRAMES = 2`, `POSE_HOLD_MS = 600`, `POSE_COOLDOWN_AFTER_PINCH_MS = 1000`, `PALM_STILL_SPEED = 0.15` (normalized units/s), `HAND_LOST_MS = 200`, `SLOT_MATCH_MAX = 0.2`, `HAND_MARGIN = 0.1`, One-Euro `minCutoff 1.0, beta 0.02, dCutoff 1.0`,
  `SNAP_DISTANCE_FACTOR = 0.10` (× radius), `CAMERA_DISTANCE_FACTOR = 4` (× radius, fov 45), `ZOOM_MIN = 0.5`, `ZOOM_MAX = 6` (× radius), `EXPLODE_MS = 600`, `EXPLODE_MAX_FACTOR = 1.0` (× radius), `PITCH_LIMIT_DEG = 80`.

## Review Focus

1. **Hand briefly lost mid-pinch (fast motion)** → part stays held for 200 ms, released only after that. Test in Task 4.
2. **Fist closes thumb and index together** → no pinch, only collapse. Test in Task 4 (`fist does not pinch`).
3. **Relaxed open hand right after dropping a part** → no accidental explode. Test in Task 4 (`no explode within 1 s after pinchEnd`).
4. **User rotated the model, then explodes/drags/snaps** → everything still correct because all math is root-local. Tests in Task 3 and Task 6 with a rotated root.
5. **Switching to the 117 MB Curta while holding a part** → held part dropped, old model, materials and textures disposed. Tests in Task 2 and Task 5 (`cancel clears heldPart`) + Task 7 browser check.

---

### Task 1: Project scaffold and model manifest

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.ts` (placeholder), `scripts/manifest.mjs`, `scripts/build-manifest.mjs`. Test `tests/manifest.test.ts`.

**Interfaces:**
- Produces: `buildManifest(dirNames: string[], filesByDir: Record<string, string[]>): ModelEntry[]` in `scripts/manifest.mjs` (plain JS with JSDoc so `node` runs it); type `ModelEntry = { id: string; name: string; url: string }` exported from `src/types/model.ts`; file `public/models.json`.

- [ ] **Step 1:** `git init`; `npm init -y`; install exact: `three@0.169.0 @mediapipe/tasks-vision@0.10.14`; dev `vite@5.4.21 typescript@5.6.3 vitest@2.1.9 @types/three@0.169.0`. Scripts: `dev`=`vite`, `test`=`vitest run`, `manifest`=`node scripts/build-manifest.mjs`. `.gitignore`: `node_modules`, `dist`, `public/models`. `tsconfig`: `strict`, `module: ESNext`, `moduleResolution: bundler`, `allowJs: true`.
- [ ] **Step 2:** `ln -s ../../3d-models public/models`.
- [ ] **Step 3: Failing tests:** `picks the glb in each folder` (`['01-iphone-12']`, files `['original-fbx.zip','model-4k.glb']` → `[{id:'01-iphone-12', name:'Iphone 12', url:'models/01-iphone-12/model-4k.glb'}]`); `prefers model.glb over model-4k.glb`; `skips dot-folders and folders without glb`; `sorts by folder name`.
- [ ] **Step 4:** `npx vitest run tests/manifest.test.ts` → FAIL.
- [ ] **Step 5:** Implement (name = folder minus `NN-` prefix, dashes → spaces, first letter upper-case; glb rule: `model.glb` else lexicographically first `model*.glb`). `build-manifest.mjs` reads `public/models/*` and writes `public/models.json`.
- [ ] **Step 6:** Tests PASS; `npm run manifest` → 9 entries.
- [ ] **Step 7:** Commit `feat: scaffold project and model manifest`.

### Task 2: Load a model and extract its parts

**Files:** Create `src/scene/types.ts`, `src/scene/parts.ts`, `src/scene/modelLoader.ts`, `src/scene/viewer.ts`. Test `tests/parts.test.ts`.

**Interfaces:**
- Produces (`src/scene/types.ts`):
  - `interface Part { id: string; name: string; object: THREE.Object3D; homePosition: THREE.Vector3; homeCenter: THREE.Vector3; placed: boolean }` (both vectors root-local)
  - `interface LoadedModel { root: THREE.Group; parts: Part[]; radius: number }`
- `buildPivot(scene: THREE.Object3D): { root: THREE.Group; radius: number }` — `scene.updateWorldMatrix(true, true)`; bounding sphere of the scene; new Group `root` at origin; `scene.position.sub(center)` so the sphere center is at root origin; `root.add(scene)`.
- `extractParts(root: THREE.Group): Part[]` — a part is a `Mesh` with no `Mesh` ancestor, except that a `Group` whose children are all Meshes (multi-primitive glTF mesh) is one part. Each part is moved with `root.attach(obj)` (keeps world transform) so it becomes a direct child of `root`. `id = \`${index}:${name || 'part'}\``, `homePosition = obj.position.clone()`, `homeCenter` = root-local bbox center, `placed = true`.
- `loadModel(url: string, onProgress?: (ratio: number) => void): Promise<LoadedModel>` — GLTFLoader; ignore `gltf.animations`; `buildPivot` then `extractParts`.
- `disposeModel(m: LoadedModel): void` — disposes every geometry, material and every texture on those materials.
- `createViewer(canvas: HTMLCanvasElement): Viewer`, `Viewer { scene: THREE.Scene; camera: THREE.PerspectiveCamera; renderer: THREE.WebGLRenderer; setModel(m: LoadedModel | null): void; onFrame(cb: (dtMs: number) => void): void }` — fov 45, camera at `(0, 0, CAMERA_DISTANCE_FACTOR × radius)` looking at origin, `setPixelRatio(Math.min(devicePixelRatio, 2))`, hemisphere + directional light, `outputColorSpace = SRGBColorSpace`.

- [ ] **Step 1: Failing tests** (BoxGeometry meshes, no renderer): `one part per mesh`; `mesh nested under mesh stays one part`; `group of only meshes is one part`; `parts become direct children of root and keep world position` (mesh at (2,0,0) inside group at (1,0,0) rotated 90° about Y → world position unchanged after extract); `pivot puts sphere center at root origin`; `ids are unique with duplicate names`; `disposeModel disposes geometries, materials and textures` (spies).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement `parts.ts`, `modelLoader.ts`. **Step 4:** Run → PASS.
- [ ] **Step 5:** Implement `viewer.ts` + temporary `<select>` from `models.json` in `main.ts`. In the browser pane load all 9: each renders centered, no console errors. Check iPhone, guitar and Curta rest poses look assembled; if one does not, note it in the commit message (do not add animation handling in v1).
- [ ] **Step 6:** Commit `feat: load models and extract parts`.

### Task 3: Explode and collapse

**Files:** Create `src/scene/explode.ts`. Test `tests/explode.test.ts`.

**Interfaces:**
- Consumes: `Part`, `LoadedModel`.
- Produces: `explodeOffset(homeCenter: THREE.Vector3, radius: number, factor: number): THREE.Vector3` (direction = homeCenter from root origin; zero-length → +Y; magnitude = `EXPLODE_MAX_FACTOR × radius × factor`).
- `class Exploder { constructor(model: LoadedModel, getHeld: () => Part | null); explode(): void; collapse(): void; update(dtMs: number): void; onChange(cb: () => void): void; dispose(): void; readonly state: 'assembled' | 'exploding' | 'exploded' | 'collapsing' }`
  - `explode()` (no-op unless `assembled`): animate each part from its current position to `homePosition + offset` over `EXPLODE_MS` (ease-in-out), sets all `placed = false`, fires `onChange` once.
  - `collapse()` (no-op if `assembled` or `collapsing`): animate each part from its current position to `homePosition`; at the end all `placed = true`, fires `onChange`.
  - `update` writes positions only while animating and never moves the part returned by `getHeld()`.

- [ ] **Step 1: Failing tests:** `offset points away from origin`; `factor 0 gives zero`; `part at origin goes +Y`; `explode reaches target after 600 ms` (half at 300 ± easing); `explode works the same after root is rotated` (positions compared in root-local space); `collapse returns parts home and marks placed`; `explode is a no-op when exploded`; `held part is not moved`; `onChange fires on explode and collapse end`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Temporary keys E/C in `main.ts`; check iPhone and V8 in the browser.
- [ ] **Step 6:** Commit `feat: explode and collapse models`.

### Task 4: Hand tracking and gesture recognition

**Files:** Create `src/tracking/types.ts`, `src/tracking/handTracker.ts`, `src/gestures/constants.ts`, `src/gestures/oneEuro.ts`, `src/gestures/classify.ts`, `src/gestures/gestureTracker.ts`. Tests `tests/classify.test.ts`, `tests/gestureTracker.test.ts`, `tests/oneEuro.test.ts`, fixtures `tests/fixtures/hands.ts` (`openHand(at?)`, `fist(at?)`, `pinchHand(ratio, at?)` returning 21 landmarks with wrist at `at`).

**Interfaces:**
- Produces (`src/tracking/types.ts`):
  - `type Vec3 = { x: number; y: number; z: number }` (x,y in 0..1, already mirrored; z relative depth, unused in v1)
  - `interface RawHand { landmarks: Vec3[] }` (21)
  - `interface HandFrame { timeMs: number; aspect: number; hands: RawHand[] }` (aspect = videoWidth / videoHeight)
  - `type HandSlot = 'A' | 'B'`
  - `type GestureEvent = { type: 'pinchStart' | 'pinchMove' | 'pinchEnd'; hand: HandSlot; point: Vec3 } | { type: 'explode' } | { type: 'collapse' } | { type: 'zoomBy'; factor: number }` (`zoomBy` is emitted only by mouse input)
- `class OneEuroFilter { constructor(minCutoff: number, beta: number, dCutoff: number); filter(value: number, tMs: number): number; reset(): void }`
- `classifyHand(hand: RawHand, aspect: number, wasPinching: boolean): { pinching: boolean; pinchPoint: Vec3; openPalm: boolean; fist: boolean }` — distances use `x × aspect`; pinchPoint = midpoint of landmarks 4 and 8; openPalm = tips 8,12,16,20 each farther from wrist (0) than their PIP (6,10,14,18); fist = each tip closer to wrist than its MCP (5,9,13,17); `pinching = !fist && (wasPinching ? ratio < PINCH_END : ratio < PINCH_START)`.
- `class GestureTracker { update(frame: HandFrame): GestureEvent[] }`
  - Slots: each hand matched to the previous slot with the nearest wrist (≤ `SLOT_MATCH_MAX`), else a free slot; max 2.
  - Pinch: state change needs `PINCH_DEBOUNCE_FRAMES`; `pinchStart` uses the smoothed point from the first debounce frame; `pinchMove` every frame while pinching (One-Euro on x and y per slot); a fist forces `pinchEnd`.
  - Lost hand: while absent ≤ `HAND_LOST_MS` nothing is emitted; after that `pinchEnd` at the last point, slot freed.
  - Poses: open palm held `POSE_HOLD_MS`, wrist speed < `PALM_STILL_SPEED`, no slot pinching, and ≥ `POSE_COOLDOWN_AFTER_PINCH_MS` since the last `pinchEnd` → one `explode`; fist held `POSE_HOLD_MS` → one `collapse`; each re-arms only after its pose is released.
- `startHandTracker(video: HTMLVideoElement, onFrame: (f: HandFrame) => void): Promise<{ stop(): void }>` — `getUserMedia({ video: { width: 1280, height: 720 } })`; `FilesetResolver.forVisionTasks(<WASM URL>)`; `HandLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: <MODEL URL>, delegate: 'GPU' }, runningMode: 'VIDEO', numHands: 2 })`, on error retry with `delegate: 'CPU'`; loop on `requestAnimationFrame`, call `detectForVideo(video, performance.now())` only when `video.currentTime` changed; map `result.landmarks` to `RawHand` with `x' = 1 - x`; ignore `result.handedness`. Rejects with `Error('camera-denied')` (NotAllowedError) or `Error('no-camera')` (NotFoundError).

- [ ] **Step 1: Failing tests:**
  - oneEuro: `constant input passes through`; `reduces jitter on noisy input` (variance down).
  - classify: `open hand is openPalm`; `fist is fist`; `fist does not pinch`; `ratio 0.25 starts pinch`; `ratio 0.40 does not start pinch`; `hysteresis keeps pinch during ratio 0.31–0.44`; `ratio 0.50 ends pinch`; `aspect scales x distances` (same landmarks, aspect 16/9 vs 1 → different ratio).
  - gestureTracker: `pinchStart after 2 frames, not 1`; `pinchMove each frame while pinching`; `hand absent 100 ms → no pinchEnd`; `hand absent 250 ms → pinchEnd at last point`; `two hands keep their slots when crossing paths slowly`; `explode once after open palm held 600 ms` (frames every 33 ms to 700 ms); `no explode while pinching`; `no explode within 1 s after pinchEnd`; `no explode when palm is moving`; `collapse re-arms only after fist released`; `fist during pinch emits pinchEnd`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement constants, oneEuro, classify, gestureTracker. **Step 4:** PASS.
- [ ] **Step 5:** Implement `handTracker.ts`; in `main.ts` show the `<video>` with CSS `transform: scaleX(-1)` (bottom-right, 240 px wide) and a canvas overlay drawing the already-mirrored landmarks **without** CSS mirroring. Real-hand check (user at camera): dots follow fingers; a debug log shows pinchStart/End, explode, collapse.
- [ ] **Step 6:** Commit `feat: hand tracking and gesture recognition`.

### Task 5: Interaction (rotate, zoom, grab) + mouse fallback

**Files:** Create `src/interaction/constants.ts`, `src/interaction/mapping.ts`, `src/interaction/controller.ts`, `src/interaction/mouseInput.ts`. Tests `tests/mapping.test.ts`, `tests/controller.test.ts`.

**Interfaces:**
- Consumes: `GestureEvent`, `HandSlot`, `Vec3`, `LoadedModel`, `Part`, `Exploder`.
- Produces:
  - `imageToNdc(p: Vec3): THREE.Vector2` — `u = clamp((p.x - HAND_MARGIN) / (1 - 2·HAND_MARGIN), 0, 1)`, same for v; `ndc = (u·2 - 1, -(v·2 - 1))`.
  - `class InteractionController { constructor(opts: { camera: THREE.PerspectiveCamera; model: LoadedModel; exploder: Exploder; pickPart: (ndc: THREE.Vector2) => Part | null; onGrab?: (p: Part) => void; onRelease?: (p: Part) => void }); handle(e: GestureEvent): void; cancel(): void; readonly heldPart: Part | null }`
  - Per-slot state `Map<HandSlot, { mode: 'grab' | 'rotate' | 'zoom'; last: Vec3 }>`; one `heldPart` at most.
  - `pinchStart`: `pickPart` (raycast happens only here). Hit and nothing held → `grab`, call `onGrab`. Hit while a part is already held → ignore that slot. Miss → `rotate`; if the other slot is already `rotate`, both switch to `zoom` (capture `startCamDist`, `startHandDist`).
  - `pinchMove` grab: intersect the ray with the plane through the grab point whose normal is the camera direction; convert the hit with `model.root.worldToLocal`; move the part keeping the grab offset.
  - `pinchMove` rotate: `root.rotation.y += Δx · 2π`, `root.rotation.x += Δy · π`, x clamped to ±`PITCH_LIMIT_DEG`.
  - zoom: `dist = clamp(startCamDist · startHandDist / curHandDist, ZOOM_MIN·r, ZOOM_MAX·r)`; camera at `dir · dist` looking at origin. `zoomBy`: `dist · factor`, same clamp.
  - `pinchEnd`: grab → release, call `onRelease`; zoom → the other slot goes back to `rotate`, re-anchored (Δ = 0).
  - `explode` / `collapse`: `collapse` first calls `cancel()`; then forward to exploder.
  - `cancel()`: drops the held part with no snap check and clears all slot state.
- `attachMouseInput(canvas: HTMLCanvasElement, emit: (e: GestureEvent) => void): () => void` — left drag = slot `A` pinchStart/Move/End with point from canvas coords mapped inversely through the margin; wheel → `zoomBy` (`factor = 1.1` per notch out, `1/1.1` in); keys `E` explode, `C` collapse.
- `pickPart` is built in `main.ts`: `Raycaster.intersectObjects(parts.map(p => p.object), true)`, first hit → owning part (walk up to a direct child of root).

- [ ] **Step 1: Failing tests** (fake `pickPart`, camera at (0,0,10) looking at origin): mapping `margin maps 0.1→-1 and 0.9→+1`, `clamps outside the margin`; controller `pinch on part holds it and pinchEnd calls onRelease`; `drag moves part parallel to the screen in root-local space` (also with root rotated 90° about Y); `pinch on empty space rotates root` (Δx 0.25 → yaw π/2); `pitch clamps at 80°`; `two empty pinches zoom from start distance and clamp`; `second pinch on a part while one is held is ignored`; `no zoom while a part is held`; `releasing one zoom hand resumes rotate without a jump`; `collapse cancels held part first`; `cancel clears heldPart`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Wire gesture and mouse events into the controller in `main.ts`; browser check with the mouse, then with hands (user): rotate, zoom, grab.
- [ ] **Step 6:** Commit `feat: hand and mouse interaction`.

### Task 6: Assembly with snapping and progress

**Files:** Create `src/interaction/assembly.ts`, `src/scene/flash.ts`. Test `tests/assembly.test.ts`.

**Interfaces:**
- Consumes: `Part`, `LoadedModel`, `Exploder.onChange`.
- Produces: `class Assembly { constructor(model: LoadedModel); trySnap(part: Part, viewDirLocal: THREE.Vector3): boolean; unplace(part: Part): void; refresh(): void; progress(): { placed: number; total: number }; onChange(cb: (p: { placed: number; total: number }) => void): void }`
  - `trySnap`: `d = position − homePosition`; remove the component along `viewDirLocal` (camera direction converted to root-local, normalized); if `|d| ≤ SNAP_DISTANCE_FACTOR × radius` → position = home, `placed = true`, fire `onChange`, return true.
  - `refresh()` recounts and fires `onChange` (wired to `Exploder.onChange` in `main.ts`).
- `flashPart(part: Part, viewer: Viewer): void` — on first use clones each mesh material of that part (shared materials must not flash other parts), then pulses `emissive` green for 300 ms via `viewer.onFrame`.

- [ ] **Step 1: Failing tests:** `snaps within 10% of radius`; `does not snap at 11%`; `depth difference along the view direction is ignored`; `works with root rotated`; `progress counts placed parts`; `unplace decreases progress`; `onChange fires on snap, unplace and refresh`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Wire `onRelease → trySnap(part, viewDirLocal)` (+ `flashPart` on success), `onGrab → unplace`, `exploder.onChange → assembly.refresh`. Browser check: explode iPhone, drag a part near its spot → snaps, flashes, counter goes up; collapse → counter shows all placed.
- [ ] **Step 6:** Commit `feat: snapping assembly with progress`.

### Task 7: HUD, error states, model switching, final check

**Files:** Create `src/ui/hud.ts`, `src/ui/hud.css`. Modify `src/main.ts` (replace temporary controls).

**Interfaces:**
- Produces: `createHud(root: HTMLElement): { setModels(list: ModelEntry[], onPick: (m: ModelEntry) => void): void; setLoading(ratio: number | null): void; setProgress(p: { placed: number; total: number }): void; setGesture(label: string): void; showError(text: string | null): void }`.
  - Layout: top-left model picker; top-right `Placed 12 / 159`; bottom-left gesture label (`Pinch`, `Open palm 0.4 s`, `Fist`, `—`); bottom-right mirrored camera preview with landmarks; center loading bar.
  - Error texts (exact): `camera-denied` → "Camera blocked — allow it in the browser, or use the mouse (drag, wheel, E/C)"; `no-camera` → "No camera found — mouse controls still work".
  - Model switch order: `controller.cancel()` → `exploder.dispose()` → `viewer.setModel(null)` → `disposeModel(old)` → load new → new `Exploder`, `Assembly`, `InteractionController` → `hud.setProgress`.

- [ ] **Step 1:** Implement HUD and wiring.
- [ ] **Step 2:** `npm test` → all suites PASS.
- [ ] **Step 3: Browser verification:** load all 9 models; iPhone: explode → grab 3 parts → snap back → counter updates → collapse; rotate and zoom; deny camera permission → error text, mouse still works; switch to Curta (117 MB) while holding a part → loading bar, part dropped, no console errors.
- [ ] **Step 4:** Commit `feat: HUD, error states and model switching`.

---

## Later versions (separate plans, not v1)
- **Guided assembly:** highlight the next part and a ghost at its target (order: parts nearest the root origin first).
- **Part names & info:** label from the GLB node name on hover/hold; optional JSON of descriptions per model.
- **Add your own models:** drag-and-drop a GLB onto the page → same `loadModel` path.

## Execution notes
- Orchestrator: this session. Implementers: **Sonnet** subagents, one per task, each given its task + Global Constraints + Technologies. Spec/quality review per task: **Haiku** for simple tasks (1, 7), **Sonnet** for 2–6. Final whole-branch review: **Opus**.
- Dev server binds port 5173; if the sandbox blocks it, set `sandbox.network.allowLocalBinding: true` or run `npm run dev` yourself.
- Real-hand checks in Tasks 4, 5 and 7 need the user at the camera; everything else is verified by tests and the mouse fallback.
