/**
 * Post-procesamiento puro (sin DOM) para la salida de YOLO (Ultralytics v8 / 11) exportado a ONNX.
 *
 * Salida del modelo: tensor [1, 4 + numClases, numAnclas] (canales primero).
 *   - Filas 0..3: caja (cx, cy, w, h) en píxeles de la entrada letterbox.
 *   - Filas 4..:  puntaje por clase (ya pasado por sigmoide, sin "objectness").
 * En COCO la clase 0 es "person".
 */

export const COCO_PERSON_CLASS = 0;

/**
 * Extrae las cajas de personas con puntaje >= scoreThreshold.
 * Igual que Ultralytics (multi_label=False), una ancla solo cuenta como persona
 * si "person" es su clase de mayor puntaje.
 */
export function decodePersons(output, dims, { scoreThreshold = 0.25, classIndex = COCO_PERSON_CLASS } = {}) {
  if (!dims || dims.length !== 3) {
    throw new Error(`Forma de salida inesperada: [${dims}]`);
  }
  const channels = dims[1];
  const numAnchors = dims[2];
  const numClasses = channels - 4;
  if (numClasses <= classIndex) {
    throw new Error(`El modelo tiene ${numClasses} clases; no incluye la clase ${classIndex}.`);
  }

  const detections = [];
  const scoreRow = (4 + classIndex) * numAnchors;

  for (let i = 0; i < numAnchors; i++) {
    const score = output[scoreRow + i];
    if (!(score >= scoreThreshold)) continue;

    let isBest = true;
    for (let c = 0; c < numClasses; c++) {
      if (c !== classIndex && output[(4 + c) * numAnchors + i] > score) {
        isBest = false;
        break;
      }
    }
    if (!isBest) continue;

    const cx = output[i];
    const cy = output[numAnchors + i];
    const w = output[2 * numAnchors + i];
    const h = output[3 * numAnchors + i];
    detections.push({ x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2, score });
  }
  return detections;
}

export function boxArea(b) {
  return Math.max(0, b.x2 - b.x1) * Math.max(0, b.y2 - b.y1);
}

export function iou(a, b) {
  const ix = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const iy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  const inter = ix * iy;
  if (inter <= 0) return 0;
  return inter / (boxArea(a) + boxArea(b) - inter);
}

/** Supresión de no máximos (NMS) voraz, ordenada por puntaje. */
export function nonMaxSuppression(boxes, iouThreshold = 0.45, maxDetections = 300) {
  const sorted = boxes.slice().sort((a, b) => b.score - a.score);
  const keep = [];
  const suppressed = new Uint8Array(sorted.length);
  for (let i = 0; i < sorted.length && keep.length < maxDetections; i++) {
    if (suppressed[i]) continue;
    const cur = sorted[i];
    keep.push(cur);
    for (let j = i + 1; j < sorted.length; j++) {
      if (!suppressed[j] && iou(cur, sorted[j]) > iouThreshold) suppressed[j] = 1;
    }
  }
  return keep;
}

/**
 * Parámetros de letterbox: escala la imagen manteniendo proporción y la centra
 * en un lienzo cuadrado de inputSize x inputSize (relleno gris 114, como Ultralytics).
 */
export function letterboxParams(srcW, srcH, inputSize) {
  const scale = Math.min(inputSize / srcW, inputSize / srcH);
  const newW = Math.round(srcW * scale);
  const newH = Math.round(srcH * scale);
  const padX = Math.floor((inputSize - newW) / 2);
  const padY = Math.floor((inputSize - newH) / 2);
  return { scale, newW, newH, padX, padY, srcW, srcH, inputSize };
}

/** Convierte cajas del espacio letterbox al espacio de la imagen original. */
export function unletterbox(boxes, { scale, padX, padY, srcW, srcH }) {
  return boxes.map((b) => ({
    ...b,
    x1: clamp((b.x1 - padX) / scale, 0, srcW),
    y1: clamp((b.y1 - padY) / scale, 0, srcH),
    x2: clamp((b.x2 - padX) / scale, 0, srcW),
    y2: clamp((b.y2 - padY) / scale, 0, srcH),
  }));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Convierte píxeles RGBA (ImageData.data) a tensor float32 CHW normalizado a [0, 1].
 */
export function rgbaToChwFloat(rgba, width, height) {
  const plane = width * height;
  const out = new Float32Array(3 * plane);
  for (let p = 0, i = 0; p < plane; p++, i += 4) {
    out[p] = rgba[i] / 255;
    out[plane + p] = rgba[i + 1] / 255;
    out[2 * plane + p] = rgba[i + 2] / 255;
  }
  return out;
}
