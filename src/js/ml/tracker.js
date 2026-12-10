/**
 * Rastreador multi-persona (sin DOM), inspirado en ByteTrack, para contar personas DISTINTAS.
 *
 * Idea:
 *  - Cada persona detectada se asocia a una "pista" (track) entre cuadros por IoU entre la caja
 *    predicha de la pista (posición + velocidad) y la nueva detección.
 *  - Asociación en dos etapas: primero detecciones de alta confianza; luego detecciones de baja
 *    confianza solo para mantener vivas pistas ya confirmadas (oclusiones parciales, desenfoque).
 *  - Si el IoU es 0 (cuadros muy espaciados o personas rápidas), se intenta por distancia
 *    entre centros relativa al tamaño de la caja.
 *  - Una pista nueva es "tentativa"; se CONFIRMA tras `minHits` asociaciones. Solo al confirmarse
 *    recibe un ID visible y suma 1 al conteo de personas distintas. Así los falsos positivos de un
 *    solo cuadro no inflan el conteo.
 *  - Una pista confirmada que deja de verse se conserva `maxAgeMs` para recuperarla si la persona
 *    reaparece (p. ej. tras pasar detrás de otra persona) sin contarla dos veces.
 *
 * El tiempo se maneja en milisegundos (tiempo del video o reloj real), así el comportamiento no
 * depende de la velocidad del dispositivo.
 */

import { iou } from './yoloPostprocess.js';

const TRAIL_LENGTH = 40;

export class PersonTracker {
  constructor(options = {}) {
    this.configure(options);
    this.reset();
  }

  configure({
    highThreshold = this.highThreshold ?? 0.45,
    matchIou = this.matchIou ?? 0.25,
    lowMatchIou = this.lowMatchIou ?? 0.4,
    minHits = this.minHits ?? 3,
    maxAgeMs = this.maxAgeMs ?? 2000,
    maxCenterDistance = this.maxCenterDistance ?? 0.75,
  } = {}) {
    this.highThreshold = highThreshold;
    this.matchIou = matchIou;
    this.lowMatchIou = lowMatchIou;
    this.minHits = Math.max(1, Math.round(minHits));
    this.maxAgeMs = maxAgeMs;
    this.maxCenterDistance = maxCenterDistance;
  }

  reset() {
    this.tracks = [];
    this.uniqueCount = 0;
    this.maxSimultaneous = 0;
    this._internalId = 0;
  }

  /**
   * @param {Array<{x1,y1,x2,y2,score}>} detections Detecciones de personas (ya con NMS).
   * @param {number} timestampMs Marca de tiempo del cuadro.
   * @returns {{ tracks: object[], inScene: number, uniqueCount: number, maxSimultaneous: number, newlyCounted: object[] }}
   */
  update(detections, timestampMs) {
    const high = detections.filter((d) => d.score >= this.highThreshold);
    const low = detections.filter((d) => d.score < this.highThreshold);

    for (const t of this.tracks) {
      t.predicted = predictBox(t, timestampMs, this.maxAgeMs);
      t.matchedThisFrame = false;
    }

    // Etapa 1: detecciones de alta confianza con todas las pistas (confirmadas primero).
    const ordered = [...this.tracks].sort((a, b) => Number(b.confirmed) - Number(a.confirmed));
    const stage1 = greedyMatch(ordered, high, this.matchIou, this.maxCenterDistance);
    stage1.matches.forEach(([t, d]) => this._applyMatch(t, d, timestampMs));

    // Etapa 2: detecciones de baja confianza solo para pistas confirmadas aún sin asociar.
    const pendingConfirmed = stage1.unmatchedTracks.filter((t) => t.confirmed);
    const stage2 = greedyMatch(pendingConfirmed, low, this.lowMatchIou, 0);
    stage2.matches.forEach(([t, d]) => this._applyMatch(t, d, timestampMs));

    // Pistas sin asociar: las tentativas se descartan pronto; las confirmadas esperan maxAgeMs.
    for (const t of this.tracks) {
      if (t.matchedThisFrame) continue;
      t.misses += 1;
    }
    this.tracks = this.tracks.filter((t) => {
      if (t.matchedThisFrame) return true;
      if (!t.confirmed) return t.misses <= 1;
      return timestampMs - t.lastSeen <= this.maxAgeMs;
    });

    // Detecciones de alta confianza sin pista: crean pistas tentativas.
    for (const d of stage1.unmatchedDetections) {
      this.tracks.push(this._createTrack(d, timestampMs));
    }

    // Confirmación y conteo de personas distintas.
    const newlyCounted = [];
    for (const t of this.tracks) {
      if (!t.confirmed && t.hits >= this.minHits) {
        t.confirmed = true;
        this.uniqueCount += 1;
        t.id = this.uniqueCount;
        t.firstCountedAt = timestampMs;
        newlyCounted.push(t);
      }
    }

    const visible = this.tracks.filter((t) => t.confirmed && t.matchedThisFrame);
    const inScene = visible.length;
    if (inScene > this.maxSimultaneous) this.maxSimultaneous = inScene;

    return {
      tracks: this.tracks,
      visible,
      inScene,
      uniqueCount: this.uniqueCount,
      maxSimultaneous: this.maxSimultaneous,
      newlyCounted,
    };
  }

  _createTrack(det, timestampMs) {
    this._internalId += 1;
    const c = center(det);
    return {
      key: this._internalId,
      id: null, // ID visible, solo al confirmarse
      box: { x1: det.x1, y1: det.y1, x2: det.x2, y2: det.y2 },
      score: det.score,
      vx: 0,
      vy: 0,
      hits: 1,
      misses: 0,
      confirmed: false,
      lastSeen: timestampMs,
      firstSeen: timestampMs,
      matchedThisFrame: true,
      predicted: null,
      trail: [c],
    };
  }

  _applyMatch(track, det, timestampMs) {
    const prev = center(track.box);
    const next = center(det);
    const dt = timestampMs - track.lastSeen;
    if (dt > 0) {
      const instVx = (next.x - prev.x) / dt;
      const instVy = (next.y - prev.y) / dt;
      const alpha = track.hits <= 1 ? 1 : 0.4;
      track.vx = (1 - alpha) * track.vx + alpha * instVx;
      track.vy = (1 - alpha) * track.vy + alpha * instVy;
    }
    track.box = { x1: det.x1, y1: det.y1, x2: det.x2, y2: det.y2 };
    track.score = det.score;
    track.hits += 1;
    track.misses = 0;
    track.lastSeen = timestampMs;
    track.matchedThisFrame = true;
    track.trail.push(next);
    if (track.trail.length > TRAIL_LENGTH) track.trail.shift();
  }
}

function center(b) {
  return { x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 };
}

function predictBox(track, timestampMs, maxAgeMs) {
  const dt = Math.min(Math.max(0, timestampMs - track.lastSeen), maxAgeMs);
  const dx = track.vx * dt;
  const dy = track.vy * dt;
  const b = track.box;
  return { x1: b.x1 + dx, y1: b.y1 + dy, x2: b.x2 + dx, y2: b.y2 + dy };
}

/**
 * Asociación voraz por mayor similitud. Primero IoU; para lo que quede, si
 * maxCenterDistance > 0, distancia entre centros normalizada por la diagonal de la caja
 * (con tamaños compatibles).
 */
function greedyMatch(tracks, dets, minIou, maxCenterDistance) {
  const matches = [];
  const usedT = new Set();
  const usedD = new Set();

  const pairs = [];
  tracks.forEach((t, ti) => {
    dets.forEach((d, di) => {
      const v = iou(t.predicted, d);
      if (v >= minIou) pairs.push([v, ti, di]);
    });
  });
  pairs.sort((a, b) => b[0] - a[0]);
  for (const [, ti, di] of pairs) {
    if (usedT.has(ti) || usedD.has(di)) continue;
    usedT.add(ti);
    usedD.add(di);
    matches.push([tracks[ti], dets[di]]);
  }

  if (maxCenterDistance > 0) {
    const distPairs = [];
    tracks.forEach((t, ti) => {
      if (usedT.has(ti)) return;
      const tb = t.predicted;
      const tw = tb.x2 - tb.x1;
      const th = tb.y2 - tb.y1;
      const diag = Math.hypot(tw, th) || 1;
      const tc = center(tb);
      dets.forEach((d, di) => {
        if (usedD.has(di)) return;
        const dw = d.x2 - d.x1;
        const dh = d.y2 - d.y1;
        const sizeRatio = (dw * dh) / Math.max(1, tw * th);
        if (sizeRatio < 0.4 || sizeRatio > 2.5) return;
        const dc = center(d);
        const dist = Math.hypot(dc.x - tc.x, dc.y - tc.y) / diag;
        if (dist <= maxCenterDistance) distPairs.push([dist, ti, di]);
      });
    });
    distPairs.sort((a, b) => a[0] - b[0]);
    for (const [, ti, di] of distPairs) {
      if (usedT.has(ti) || usedD.has(di)) continue;
      usedT.add(ti);
      usedD.add(di);
      matches.push([tracks[ti], dets[di]]);
    }
  }

  return {
    matches,
    unmatchedTracks: tracks.filter((_, i) => !usedT.has(i)),
    unmatchedDetections: dets.filter((_, i) => !usedD.has(i)),
  };
}
