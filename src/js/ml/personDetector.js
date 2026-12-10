/**
 * PersonDetector: detección de personas con YOLO11n (Ultralytics, COCO) exportado a ONNX
 * y ejecutado en el navegador con ONNX Runtime Web (WebGPU si está disponible, si no WASM).
 */

import {
  decodePersons,
  nonMaxSuppression,
  letterboxParams,
  unletterbox,
  rgbaToChwFloat,
} from './yoloPostprocess.js';

const ORT_VERSION = '1.31.1';
const ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
const MODEL_URL = './assets/models/yolo11n.onnx';
export const DETECTOR_LABEL = 'YOLO11n';

class PersonDetector {
  constructor() {
    this.ort = null;
    this.session = null;
    this.modelBuffer = null;
    this.provider = null; // 'webgpu' | 'wasm'
    this.loading = null;
    this.inputName = null;
    this.outputName = null;
    this.prepCanvas = document.createElement('canvas');
    this.prepCtx = this.prepCanvas.getContext('2d', { willReadFrequently: true });
    this.lastInferenceMs = 0;
  }

  isReady() {
    return Boolean(this.session);
  }

  /** Carga ONNX Runtime + el modelo (una sola vez). */
  load({ onProgress = null } = {}) {
    if (this.session) return Promise.resolve(this.info());
    if (!this.loading) {
      this.loading = this._load(onProgress).catch((err) => {
        this.loading = null;
        throw err;
      });
    }
    return this.loading;
  }

  info() {
    return { label: DETECTOR_LABEL, provider: this.provider };
  }

  async _load(onProgress) {
    const wantGpu = Boolean(navigator.gpu);
    onProgress?.('Cargando ONNX Runtime...', 3);
    const bundle = wantGpu ? 'ort.webgpu.min.mjs' : 'ort.wasm.min.mjs';
    const mod = await import(/* webpackIgnore: true */ `${ORT_CDN}${bundle}`);
    this.ort = mod.InferenceSession ? mod : mod.default;
    this.ort.env.wasm.wasmPaths = ORT_CDN;
    // Multihilo solo funciona con aislamiento de origen cruzado (COOP/COEP).
    this.ort.env.wasm.numThreads = window.crossOriginIsolated
      ? Math.min(4, navigator.hardwareConcurrency || 1)
      : 1;

    this.modelBuffer = await this._fetchModel(onProgress);

    onProgress?.('Preparando red neuronal...', 92);
    const providers = wantGpu ? ['webgpu', 'wasm'] : ['wasm'];
    let lastErr = null;
    for (const ep of providers) {
      try {
        await this._createSession(ep);
        // Prueba real: algunos GPUs crean la sesión pero fallan al ejecutar.
        await this._run(new Float32Array(3 * 320 * 320), 320);
        onProgress?.(`${DETECTOR_LABEL} listo (${ep.toUpperCase()})`, 100);
        return this.info();
      } catch (err) {
        console.warn(`[PersonDetector] Proveedor ${ep} no disponible:`, err);
        lastErr = err;
        this.session = null;
      }
    }
    throw new Error(`No se pudo iniciar ${DETECTOR_LABEL}: ${lastErr?.message || lastErr}`);
  }

  async _createSession(ep) {
    this.session = await this.ort.InferenceSession.create(this.modelBuffer, {
      executionProviders: [ep],
      graphOptimizationLevel: 'all',
    });
    this.provider = ep;
    this.inputName = this.session.inputNames[0];
    this.outputName = this.session.outputNames[0];
  }

  async _fetchModel(onProgress) {
    const res = await fetch(MODEL_URL);
    if (!res.ok) {
      throw new Error(`No se encontró el modelo (${MODEL_URL}, HTTP ${res.status}).`);
    }
    // content-length puede venir comprimido o faltar: se usa solo como referencia de progreso.
    const total = Number(res.headers.get('content-length')) || 0;
    if (!res.body) return new Uint8Array(await res.arrayBuffer());

    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      const pct = total ? Math.min(99, Math.round((received / total) * 100)) : null;
      onProgress?.(
        pct !== null
          ? `Descargando ${DETECTOR_LABEL} (${pct}%)...`
          : `Descargando ${DETECTOR_LABEL} (${(received / 1e6).toFixed(1)} MB)...`,
        5 + Math.round((pct ?? 50) * 0.85)
      );
    }
    const buf = new Uint8Array(received);
    let offset = 0;
    for (const c of chunks) {
      buf.set(c, offset);
      offset += c.length;
    }
    return buf;
  }

  async _run(chw, inputSize) {
    const tensor = new this.ort.Tensor('float32', chw, [1, 3, inputSize, inputSize]);
    const results = await this.session.run({ [this.inputName]: tensor });
    const out = results[this.outputName];
    const data = out.data;
    const dims = out.dims;
    tensor.dispose?.();
    out.dispose?.();
    return { data, dims };
  }

  /**
   * Detecta personas en un canvas/imagen/video.
   * @returns {Promise<Array<{x1,y1,x2,y2,score}>>} cajas en coordenadas de la fuente.
   */
  async detect(source, { inputSize = 640, scoreThreshold = 0.1, iouThreshold = 0.45 } = {}) {
    if (!this.session) throw new Error('El detector aún no está cargado.');
    const srcW = source.videoWidth || source.naturalWidth || source.width;
    const srcH = source.videoHeight || source.naturalHeight || source.height;
    if (!srcW || !srcH) return [];

    const lb = letterboxParams(srcW, srcH, inputSize);
    if (this.prepCanvas.width !== inputSize) {
      this.prepCanvas.width = inputSize;
      this.prepCanvas.height = inputSize;
    }
    const ctx = this.prepCtx;
    ctx.fillStyle = 'rgb(114,114,114)';
    ctx.fillRect(0, 0, inputSize, inputSize);
    ctx.drawImage(source, 0, 0, srcW, srcH, lb.padX, lb.padY, lb.newW, lb.newH);
    const pixels = ctx.getImageData(0, 0, inputSize, inputSize).data;
    const chw = rgbaToChwFloat(pixels, inputSize, inputSize);

    const t0 = performance.now();
    let out;
    try {
      out = await this._run(chw, inputSize);
    } catch (err) {
      if (this.provider !== 'webgpu') throw err;
      console.warn('[PersonDetector] Falló WebGPU en ejecución; cambiando a WASM.', err);
      await this.session.release?.();
      await this._createSession('wasm');
      out = await this._run(chw, inputSize);
    }
    this.lastInferenceMs = performance.now() - t0;

    const raw = decodePersons(out.data, out.dims, { scoreThreshold });
    const kept = nonMaxSuppression(raw, iouThreshold);
    return unletterbox(kept, lb);
  }
}

export const personDetector = new PersonDetector();
