/**
 * CountView: conteo de personas distintas con YOLO11n + seguimiento (tracker).
 *
 * Fuentes:
 *  - Cámara en vivo: cada cuadro disponible se detecta y se rastrea con el reloj real.
 *  - Video subido: se recorre por búsqueda (seek) a una tasa fija de muestreo, de modo que el
 *    resultado no depende de la velocidad del dispositivo y es reproducible.
 *  - Imagen: una sola detección; el conteo es el número de personas detectadas.
 */

import { store } from '../state/store.js';
import { cameraManager } from '../camera/cameraManager.js';
import { personDetector, DETECTOR_LABEL } from '../ml/personDetector.js';
import { PersonTracker } from '../ml/tracker.js';
import { drawCountChart } from '../utils/chart.js';

const MAX_FRAME_SIDE = 960;
const MAX_TIMELINE = 20000;
const LOW_SCORE_FLOOR = 0.1;

/**
 * "Modo de detección" presets: they only fill the existing advanced controls.
 * "equilibrado" equals the previous defaults, so the default behavior is unchanged.
 */
export const DETECTION_PRESETS = {
  rapido: { inputSize: 320, sampleFps: 5 },
  equilibrado: { inputSize: 640, sampleFps: 10 },
  preciso: { inputSize: 640, sampleFps: 15 },
};

/** Returns the preset key matching these settings, or null when they were customized. */
export function matchPreset(inputSize, sampleFps) {
  return (
    Object.keys(DETECTION_PRESETS).find(
      (key) => DETECTION_PRESETS[key].inputSize === inputSize && DETECTION_PRESETS[key].sampleFps === sampleFps
    ) || null
  );
}

export function initCountView({ showToast, onDetectorProgress = null, onDetectorReady = null, onDetectorError = null }) {
  const $ = (id) => document.getElementById(id);
  const el = {
    pill: $('countModelPill'),
    modelError: $('countModelError'),
    modelErrorDetail: $('countModelErrorDetail'),
    btnModelRetry: $('btnCountModelRetry'),
    pillText: $('countModelText'),
    btnCamera: $('btnCountCamera'),
    btnSwitchCam: $('btnCountSwitchCam'),
    btnStop: $('btnCountStop'),
    inputVideo: $('inputCountVideo'),
    inputImage: $('inputCountImage'),
    canvas: $('countCanvas'),
    placeholder: $('countPlaceholder'),
    camVideo: $('countCamVideo'),
    fileVideo: $('countFileVideo'),
    fpsChip: $('countFpsChip'),
    stateChip: $('countStateChip'),
    hudInScene: $('countHudInScene'),
    hudUnique: $('countHudUnique'),
    progressWrap: $('countProgressWrap'),
    progressFill: $('countProgressFill'),
    progressText: $('countProgressText'),
    sourceLabel: $('countSourceLabel'),
    metricUnique: $('countMetricUnique'),
    metricInScene: $('countMetricInScene'),
    metricMax: $('countMetricMax'),
    chart: $('countChart'),
    btnReset: $('btnCountReset'),
    btnCsv: $('btnCountCsv'),
    framesInfo: $('countFramesInfo'),
    confSlider: $('countConfSlider'),
    confVal: $('countConfVal'),
    iouSlider: $('countIouSlider'),
    iouVal: $('countIouVal'),
    inputSize: $('countInputSize'),
    sampleFps: $('countSampleFps'),
    minHits: $('countMinHits'),
    minHitsVal: $('countMinHitsVal'),
    maxAge: $('countMaxAge'),
    maxAgeVal: $('countMaxAgeVal'),
    presetHint: $('countPresetHint'),
  };
  const presetButtons = Array.from(document.querySelectorAll('#view-count [data-preset]'));
  const sourceButtons = Array.from(document.querySelectorAll('#view-count [data-source]'));

  const displayCtx = el.canvas.getContext('2d');
  const frameCanvas = document.createElement('canvas');
  const frameCtx = frameCanvas.getContext('2d', { willReadFrequently: true });
  const tracker = new PersonTracker();

  let runId = 0;
  let source = null; // 'camera' | 'video' | 'image' | null
  let timeline = [];
  let framesProcessed = 0;
  let fileUrl = null;
  let imageFrame = null; // copia de la última imagen analizada (para re-analizar al mover ajustes)
  let fpsFrames = 0;
  let fpsWindowStart = performance.now();
  let chartDirty = false;

  // ---------- Ajustes ----------
  function settings() {
    return {
      conf: Number(el.confSlider.value) / 100,
      iou: Number(el.iouSlider.value) / 100,
      inputSize: Number(el.inputSize.value),
      sampleFps: Number(el.sampleFps.value),
      minHits: Number(el.minHits.value),
      maxAgeMs: Number(el.maxAge.value) * 100,
    };
  }

  function applySettings() {
    const s = settings();
    el.confVal.textContent = `${Math.round(s.conf * 100)}%`;
    el.iouVal.textContent = `${Math.round(s.iou * 100)}%`;
    el.minHitsVal.textContent = String(s.minHits);
    el.maxAgeVal.textContent = `${(s.maxAgeMs / 1000).toFixed(1)} s`;
    tracker.configure({ highThreshold: s.conf, minHits: s.minHits, maxAgeMs: s.maxAgeMs });
  }

  [el.confSlider, el.iouSlider, el.minHits, el.maxAge].forEach((input) => {
    input.addEventListener('input', () => {
      applySettings();
      if (source === 'image' && (input === el.confSlider || input === el.iouSlider)) {
        reanalyzeImage();
      }
    });
  });
  el.inputSize.addEventListener('change', () => {
    if (source === 'image') reanalyzeImage();
  });
  applySettings();

  // ---------- Modo de detección (presets) ----------
  function syncPresetButtons() {
    const s = settings();
    const active = matchPreset(s.inputSize, s.sampleFps);
    presetButtons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.preset === active)));
    if (el.presetHint) {
      el.presetHint.textContent =
        `${s.inputSize} px de entrada · video a ${s.sampleFps} cuadros/s` + (active ? '' : ' · personalizado');
    }
  }

  presetButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = DETECTION_PRESETS[btn.dataset.preset];
      if (!preset) return;
      el.sampleFps.value = String(preset.sampleFps);
      el.inputSize.value = String(preset.inputSize);
      // Same path as a manual change: re-analyzes a loaded photo and re-syncs the buttons.
      el.inputSize.dispatchEvent(new Event('change'));
    });
  });
  el.inputSize.addEventListener('change', syncPresetButtons);
  el.sampleFps.addEventListener('change', syncPresetButtons);
  syncPresetButtons();

  // ---------- Modelo ----------
  function setPill(kind, text) {
    el.pill.className = `pill ${kind}`;
    el.pillText.textContent = text;
  }

  // Visible notice while the detector is unavailable (the page head with the pill is hidden).
  function setModelError(err) {
    el.modelError.hidden = !err;
    if (err) {
      el.modelErrorDetail.textContent = `${err.message || 'Error desconocido'} · No se pueden contar peatones hasta que cargue.`;
    }
  }

  el.btnModelRetry.addEventListener('click', () => {
    ensureDetector().catch(() => {});
  });

  async function ensureDetector() {
    setModelError(null);
    if (personDetector.isReady()) {
      onDetectorReady?.(personDetector.info());
      return;
    }
    setPill('warn', `Cargando ${DETECTOR_LABEL}...`);
    try {
      const info = await personDetector.load({
        onProgress: (msg, pct) => {
          setPill('warn', msg);
          el.stateChip.textContent = msg;
          onDetectorProgress?.(msg, pct);
        },
      });
      setPill('ok', `${DETECTOR_LABEL} · ${info.provider.toUpperCase()}`);
      onDetectorReady?.(info);
    } catch (err) {
      setPill('err', 'Error al cargar modelo');
      setModelError(err);
      showToast(err.message, 'err', 7000);
      onDetectorError?.(err);
      throw err;
    }
  }

  // ---------- Control de ejecución ----------
  function beginRun(kind, label) {
    runId += 1;
    source = kind;
    imageFrame = null;
    el.fileVideo.pause();
    el.sourceLabel.textContent = label;
    el.placeholder.classList.add('hidden');
    el.canvas.classList.remove('hidden');
    el.btnStop.classList.toggle('hidden', kind === 'image');
    el.btnSwitchCam.classList.toggle('hidden', kind !== 'camera');
    el.progressWrap.classList.toggle('hidden', kind !== 'video');
    el.btnCsv.disabled = true;
    sourceButtons.forEach((btn) => btn.classList.toggle('is-active', btn.dataset.source === kind));
    return runId;
  }

  function stopRun(message = 'Detenido') {
    runId += 1;
    el.fileVideo.pause();
    el.btnStop.classList.add('hidden');
    el.btnSwitchCam.classList.add('hidden');
    el.stateChip.textContent = message;
    el.btnCsv.disabled = timeline.length === 0;
  }

  function resetCounting() {
    tracker.reset();
    applySettings();
    timeline = [];
    framesProcessed = 0;
    fpsFrames = 0;
    fpsWindowStart = performance.now();
    updateMetrics(0, 0, 0);
    drawCountChart(el.chart, timeline);
    el.btnCsv.disabled = true;
  }

  el.btnStop.addEventListener('click', () => stopRun());

  el.btnReset.addEventListener('click', () => {
    resetCounting();
    if (source === 'image') reanalyzeImage();
    showToast('Conteo reiniciado.', 'info');
  });

  // ---------- Utilidades de cuadro y dibujo ----------
  function grabFrame(src, mirror = false) {
    const sw = src.videoWidth || src.naturalWidth || src.width;
    const sh = src.videoHeight || src.naturalHeight || src.height;
    const scale = Math.min(1, MAX_FRAME_SIDE / Math.max(sw, sh));
    const w = Math.round(sw * scale);
    const h = Math.round(sh * scale);
    if (frameCanvas.width !== w || frameCanvas.height !== h) {
      frameCanvas.width = w;
      frameCanvas.height = h;
    }
    frameCtx.save();
    if (mirror) {
      frameCtx.translate(w, 0);
      frameCtx.scale(-1, 1);
    }
    frameCtx.drawImage(src, 0, 0, w, h);
    frameCtx.restore();
    return frameCanvas;
  }

  const colorFor = (id) => `hsl(${(id * 67) % 360} 90% 60%)`;

  function drawLabel(ctx, text, x, y, color, fontPx) {
    ctx.font = `700 ${fontPx}px Inter, sans-serif`;
    const tw = ctx.measureText(text).width;
    const th = fontPx + 6;
    const ty = y - th < 0 ? y : y - th;
    ctx.fillStyle = color;
    ctx.fillRect(x, ty, tw + 10, th);
    ctx.fillStyle = '#020617';
    ctx.fillText(text, x + 5, ty + fontPx);
  }

  function render(frame, { boxes = [], tracks = null }) {
    const w = frame.width;
    const h = frame.height;
    if (el.canvas.width !== w || el.canvas.height !== h) {
      el.canvas.width = w;
      el.canvas.height = h;
    }
    const ctx = displayCtx;
    ctx.drawImage(frame, 0, 0);
    const lw = Math.max(2, Math.round(Math.max(w, h) / 320));
    const fontPx = Math.max(12, Math.round(Math.max(w, h) / 55));

    if (tracks) {
      for (const t of tracks) {
        if (!t.confirmed) {
          if (!t.matchedThisFrame) continue;
          ctx.setLineDash([6, 6]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.8)';
          ctx.lineWidth = Math.max(1, lw - 1);
          ctx.strokeRect(t.box.x1, t.box.y1, t.box.x2 - t.box.x1, t.box.y2 - t.box.y1);
          ctx.setLineDash([]);
          continue;
        }
        const color = colorFor(t.id);
        if (t.trail.length > 1) {
          ctx.beginPath();
          ctx.strokeStyle = color;
          ctx.globalAlpha = t.matchedThisFrame ? 0.75 : 0.3;
          ctx.lineWidth = lw;
          t.trail.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        if (!t.matchedThisFrame) continue;
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.strokeRect(t.box.x1, t.box.y1, t.box.x2 - t.box.x1, t.box.y2 - t.box.y1);
        drawLabel(ctx, `#${t.id} · ${Math.round(t.score * 100)}%`, t.box.x1, t.box.y1, color, fontPx);
      }
    } else {
      boxes.forEach((b, i) => {
        const color = colorFor(i + 1);
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.strokeRect(b.x1, b.y1, b.x2 - b.x1, b.y2 - b.y1);
        drawLabel(ctx, `${i + 1} · ${Math.round(b.score * 100)}%`, b.x1, b.y1, color, fontPx);
      });
    }
  }

  function updateMetrics(inScene, unique, maxSim) {
    el.hudInScene.textContent = String(inScene);
    el.hudUnique.textContent = String(unique);
    el.metricInScene.textContent = String(inScene);
    el.metricUnique.textContent = String(unique);
    el.metricMax.textContent = String(maxSim);
    el.framesInfo.textContent = `${framesProcessed} cuadros`;
  }

  function tickFps() {
    fpsFrames += 1;
    const now = performance.now();
    if (now - fpsWindowStart >= 750) {
      el.fpsChip.textContent = `${Math.round((fpsFrames * 1000) / (now - fpsWindowStart))} FPS`;
      fpsFrames = 0;
      fpsWindowStart = now;
    }
  }

  /** Procesa un cuadro con detector + tracker. */
  async function processFrame(frame, timestampMs, tSeconds) {
    const s = settings();
    const detections = await personDetector.detect(frame, {
      inputSize: s.inputSize,
      scoreThreshold: Math.min(LOW_SCORE_FLOOR, s.conf),
      iouThreshold: s.iou,
    });
    const result = tracker.update(detections, timestampMs);
    framesProcessed += 1;
    if (timeline.length < MAX_TIMELINE) {
      timeline.push({ t: tSeconds, inScene: result.inScene, unique: result.uniqueCount });
    }
    render(frame, { tracks: result.tracks });
    updateMetrics(result.inScene, result.uniqueCount, result.maxSimultaneous);
    tickFps();
    if (!chartDirty) {
      chartDirty = true;
      setTimeout(() => {
        chartDirty = false;
        drawCountChart(el.chart, timeline);
      }, 400);
    }
    return result;
  }

  // ---------- Cámara en vivo ----------
  function bindCameraStream() {
    if (el.camVideo.srcObject !== cameraManager.stream) {
      el.camVideo.srcObject = cameraManager.stream;
      el.camVideo.play().catch(() => {});
    }
  }

  function waitForVideoFrame(video, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      if (video.readyState >= 2 && video.videoWidth > 0) return resolve();
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('El video no entregó imágenes a tiempo.'));
      }, timeoutMs);
      const onReady = () => {
        if (video.videoWidth > 0) {
          cleanup();
          resolve();
        }
      };
      const onError = () => {
        cleanup();
        reject(new Error('No se pudo leer el video (formato no soportado por este navegador).'));
      };
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('error', onError);
      };
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('error', onError);
    });
  }

  async function startCamera() {
    const myRun = beginRun('camera', 'Cámara en vivo');
    el.stateChip.textContent = 'Iniciando...';
    try {
      await ensureDetector();
      if (myRun !== runId) return;
      if (cameraManager.mode !== 'webcam' || !cameraManager.stream) {
        await cameraManager.startWebcam();
      }
      if (myRun !== runId) return;
      bindCameraStream();
      await waitForVideoFrame(el.camVideo);
    } catch (err) {
      if (myRun !== runId) return;
      stopRun('Sin cámara');
      showToast(
        err.name === 'NotAllowedError' ? 'Permiso de cámara denegado.' : `No se pudo iniciar: ${err.message}`,
        'warn',
        5000
      );
      return;
    }
    if (myRun !== runId) return;

    resetCounting();
    el.stateChip.textContent = 'Contando en vivo';
    const startedAt = performance.now();

    const step = async () => {
      if (myRun !== runId) return;
      const video = el.camVideo;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const now = performance.now();
          const frame = grabFrame(video, cameraManager.mirrored);
          await processFrame(frame, now, (now - startedAt) / 1000);
        } catch (err) {
          console.warn('[CountView] Error en cuadro:', err);
        }
      }
      if (myRun === runId) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  el.btnCamera.addEventListener('click', startCamera);

  el.btnSwitchCam.addEventListener('click', async () => {
    try {
      await cameraManager.toggleFacingMode();
      bindCameraStream();
    } catch (err) {
      showToast(`No se pudo cambiar de cámara: ${err.message}`, 'warn');
    }
  });

  cameraManager.onChange((cam) => {
    if (source !== 'camera') return;
    if (cam.mode === 'webcam' && cameraManager.stream) {
      bindCameraStream();
    } else if (el.btnStop.classList.contains('hidden') === false) {
      stopRun('Cámara detenida');
    }
  });

  // Pausar el conteo en vivo al salir de la pestaña (ahorra batería); el video sigue procesándose.
  store.on('tab-changed', () => {
    if (store.state.activeTab !== 'count' && source === 'camera' && !el.btnStop.classList.contains('hidden')) {
      stopRun('Pausado');
    }
    if (store.state.activeTab === 'count' && !personDetector.isReady()) {
      ensureDetector().catch(() => {});
    }
  });

  // ---------- Video subido ----------
  function seekTo(video, t) {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        video.removeEventListener('seeked', done);
        resolve();
      };
      const timer = setTimeout(done, 4000);
      video.addEventListener('seeked', done);
      video.currentTime = t;
    });
  }

  /**
   * Los WebM grabados por navegadores/celulares suelen reportar duración Infinity hasta que se
   * busca al final del archivo; se fuerza esa búsqueda para obtener la duración real.
   */
  async function resolveDuration(video) {
    if (Number.isFinite(video.duration) && video.duration > 0) return video.duration;
    await seekTo(video, 1e9);
    const d = video.duration;
    await seekTo(video, 0);
    return d;
  }

  async function processVideoFile(file) {
    const myRun = beginRun('video', `Video: ${file.name}`);
    el.stateChip.textContent = 'Preparando video...';
    el.progressFill.style.width = '0%';
    el.progressText.textContent = '0%';

    const video = el.fileVideo;
    try {
      await ensureDetector();
      if (myRun !== runId) return;
      if (fileUrl) URL.revokeObjectURL(fileUrl);
      fileUrl = URL.createObjectURL(file);
      video.src = fileUrl;
      await waitForVideoFrame(video, 15000);
      // iOS Safari solo entrega cuadros al canvas después de un play() inicial.
      try {
        await video.play();
        video.pause();
      } catch {}
    } catch (err) {
      if (myRun !== runId) return;
      stopRun('Error de video');
      showToast(err.message, 'err', 6000);
      return;
    }

    const duration = await resolveDuration(video);
    if (myRun !== runId) return;
    if (!Number.isFinite(duration) || duration <= 0) {
      stopRun('Error de video');
      showToast('No se pudo determinar la duración del video. Prueba con un MP4.', 'err', 6000);
      return;
    }

    resetCounting();
    const { sampleFps } = settings();
    const step = 1 / sampleFps;
    const totalSteps = Math.max(1, Math.floor(duration / step) + 1);
    el.stateChip.textContent = 'Analizando video';

    for (let i = 0; i < totalSteps; i++) {
      if (myRun !== runId) return;
      const t = Math.min(i * step, Math.max(0, duration - 0.001));
      await seekTo(video, t);
      if (myRun !== runId) return;
      try {
        const frame = grabFrame(video);
        await processFrame(frame, t * 1000, t);
      } catch (err) {
        console.warn('[CountView] Error en cuadro de video:', err);
      }
      const pct = Math.round(((i + 1) / totalSteps) * 100);
      el.progressFill.style.width = `${pct}%`;
      el.progressText.textContent = `${pct}% · ${t.toFixed(1)} / ${duration.toFixed(1)} s`;
    }

    if (myRun !== runId) return;
    drawCountChart(el.chart, timeline);
    stopRun('Completado');
    showToast(
      `Video analizado: ${tracker.uniqueCount} peatones distintos (máx. ${tracker.maxSimultaneous} a la vez).`,
      'ok',
      6000
    );
  }

  el.inputVideo.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    el.inputVideo.value = '';
    if (file) processVideoFile(file);
  });

  // ---------- Imagen ----------
  function loadImage(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('No se pudo abrir la imagen.'));
      };
      img.src = url;
    });
  }

  async function analyzeImageFrame(frame, myRun) {
    const s = settings();
    const detections = await personDetector.detect(frame, {
      inputSize: s.inputSize,
      scoreThreshold: s.conf,
      iouThreshold: s.iou,
    });
    if (myRun !== runId) return null;
    framesProcessed = 1;
    render(frame, { boxes: detections });
    updateMetrics(detections.length, detections.length, detections.length);
    el.stateChip.textContent = 'Imagen analizada';
    return detections;
  }

  async function processImageFile(file) {
    const myRun = beginRun('image', `Imagen: ${file.name}`);
    el.stateChip.textContent = 'Analizando imagen...';
    try {
      await ensureDetector();
      const img = await loadImage(file);
      if (myRun !== runId) return;
      resetCounting();
      const frame = grabFrame(img);
      imageFrame = document.createElement('canvas');
      imageFrame.width = frame.width;
      imageFrame.height = frame.height;
      imageFrame.getContext('2d').drawImage(frame, 0, 0);
      const detections = await analyzeImageFrame(imageFrame, myRun);
      if (detections) {
        showToast(`Peatones detectados: ${detections.length}`, 'ok');
      }
    } catch (err) {
      if (myRun !== runId) return;
      el.stateChip.textContent = 'Error';
      showToast(err.message, 'err', 6000);
    }
  }

  let reanalyzePending = false;
  async function reanalyzeImage() {
    if (!imageFrame || !personDetector.isReady() || reanalyzePending) return;
    reanalyzePending = true;
    try {
      await analyzeImageFrame(imageFrame, runId);
    } finally {
      reanalyzePending = false;
    }
  }

  el.inputImage.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    el.inputImage.value = '';
    if (file) processImageFile(file);
  });

  // ---------- Exportar CSV ----------
  el.btnCsv.addEventListener('click', () => {
    if (!timeline.length) return;
    const rows = ['tiempo_s,peatones_en_escena,peatones_distintos_acumulados'];
    for (const p of timeline) rows.push(`${p.t.toFixed(3)},${p.inScene},${p.unique}`);
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `conteo-peatones-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  drawCountChart(el.chart, timeline);

  return {
    /** Loads YOLO11n (no-op when ready); used by the preload screen's "Reintentar". */
    loadDetector: () => ensureDetector(),
  };
}
