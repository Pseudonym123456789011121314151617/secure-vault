// face.js — Gesichtserkennung als zusätzliche Entsperr-Ebene.
//
// WICHTIG (Sicherheit): Die Gesichtserkennung über die Webcam ist KEIN
// kryptographischer Faktor. Sie kann theoretisch mit einem Foto getäuscht
// werden und dient als Komfort-/Zweitfaktor. Die echte Sicherheit kommt aus
// der PIN-basierten AES-256-Verschlüsselung (siehe crypto.js).
//
// Es wird nur ein 128-dimensionaler "Face-Descriptor" (eine Zahlenreihe)
// verarbeitet. Es werden KEINE Bilder gespeichert. Der Descriptor wird zudem
// VERSCHLÜSSELT im Tresor abgelegt und erst nach korrekter PIN entschlüsselt
// und verglichen.

const MODEL_URL = "./models";
// Schwellwert für die euklidische Distanz: kleiner = strenger.
const MATCH_THRESHOLD = 0.5;

let modelsLoaded = false;
let activeStream = null;

function faceapi() {
  if (!window.faceapi) {
    throw new Error("face-api.js wurde nicht geladen.");
  }
  return window.faceapi;
}

async function initBackend(f) {
  // face-api.js basiert auf TensorFlow.js und benötigt ein initialisiertes
  // Backend. WebGL ist am schnellsten; als Fallback dient die CPU.
  const tf = f.tf;
  if (!tf) return;
  try {
    await tf.setBackend("webgl");
  } catch {
    try {
      await tf.setBackend("cpu");
    } catch {
      /* tf wählt selbst ein Backend */
    }
  }
  await tf.ready();
}

async function loadModels() {
  if (modelsLoaded) return;
  const f = faceapi();
  await initBackend(f);
  await Promise.all([
    f.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
    f.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
    f.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
  ]);
  modelsLoaded = true;
}

async function startCamera(videoEl) {
  stopCamera();
  activeStream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: 480, height: 360 },
    audio: false,
  });
  videoEl.srcObject = activeStream;
  await videoEl.play();
  return activeStream;
}

function stopCamera() {
  if (activeStream) {
    activeStream.getTracks().forEach((t) => t.stop());
    activeStream = null;
  }
}

// Erfasst aus dem aktuellen Videobild genau ein Gesicht und gibt dessen
// Descriptor (Array mit 128 Zahlen) zurück. Gibt null zurück, wenn kein
// Gesicht erkannt wurde.
async function captureDescriptor(videoEl) {
  const f = faceapi();
  const options = new f.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: 0.5,
  });
  const result = await f
    .detectSingleFace(videoEl, options)
    .withFaceLandmarks()
    .withFaceDescriptor();
  if (!result) return null;
  return Array.from(result.descriptor);
}

function distance(a, b) {
  return faceapi().euclideanDistance(a, b);
}

function isMatch(stored, live) {
  if (!stored || !live) return false;
  return distance(stored, live) <= MATCH_THRESHOLD;
}

export {
  loadModels,
  startCamera,
  stopCamera,
  captureDescriptor,
  isMatch,
  distance,
  MATCH_THRESHOLD,
};
