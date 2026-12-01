import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { HandFrame, RawHand } from './types';

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

async function openCamera(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name === 'NotAllowedError') throw new Error('camera-denied');
    if (name === 'NotFoundError') throw new Error('no-camera');
    if (name === 'NotReadableError') throw new Error('camera-busy');
    throw err;
  }
}

async function createLandmarker(delegate: 'GPU' | 'CPU'): Promise<HandLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  return HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO',
    numHands: 2,
  });
}

export async function startHandTracker(
  video: HTMLVideoElement,
  onFrame: (f: HandFrame) => void,
): Promise<{ stop(): void }> {
  const stream = await openCamera();
  const releaseCamera = () => {
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };

  let landmarker: HandLandmarker;
  try {
    video.srcObject = stream;
    await video.play();
    try {
      landmarker = await createLandmarker('GPU');
    } catch (gpuErr) {
      console.warn('GPU hand tracking failed, falling back to CPU', gpuErr);
      landmarker = await createLandmarker('CPU');
    }
  } catch (err) {
    releaseCamera();
    throw err;
  }

  let running = true;
  let rafId = 0;
  let lastTime = -1;
  let lastWarn = -Infinity;
  const loop = () => {
    if (!running) return;
    rafId = requestAnimationFrame(loop);
    try {
      if (video.videoWidth > 0 && video.currentTime !== lastTime) {
        lastTime = video.currentTime;
        const now = performance.now();
        const result = landmarker.detectForVideo(video, now);
        const hands: RawHand[] = result.landmarks.map((lm) => ({
          landmarks: lm.map((p) => ({ x: 1 - p.x, y: p.y, z: p.z })),
        }));
        onFrame({ timeMs: now, aspect: video.videoWidth / video.videoHeight, hands });
      }
    } catch (err) {
      const t = performance.now();
      if (t - lastWarn >= 2000) {
        lastWarn = t;
        console.warn('hand tracking frame failed', err);
      }
    }
  };
  rafId = requestAnimationFrame(loop);

  return {
    stop() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(rafId);
      releaseCamera();
      landmarker.close();
    },
  };
}
