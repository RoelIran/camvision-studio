/**
 * VisionEngine: Real deep-learning transfer learning in the browser
 * using TensorFlow.js + direct Google Cloud Storage MobileNet v2 backbone.
 *
 * Mobile-hardened:
 * - Detects float16-only mobile WebGL GPUs (where Adam epsilon=1e-7 underflows to 0 -> NaN)
 * - Runs classifier training in full float32 precision with safe Adam epsilon=1e-4
 * - Validates finite embeddings, finite training loss, and finite softmax probabilities
 * - Auto-discards any previously saved IndexedDB model with corrupted NaN weights
 */

const IDB_MODEL_URL = 'indexeddb://camvision-studio-classifier';
const META_STORAGE_KEY = 'camvision-studio-meta-v1';

const MOBILENET_V2_GCS_URL =
  'https://storage.googleapis.com/tfjs-models/savedmodel/mobilenet_v2_1.0_224/model.json';
const MOBILENET_V2_EMBEDDING_NODE = 'module_apply_default/MobilenetV2/Logits/AvgPool';

const MOBILENET_V1_LIGHT_GCS_URL =
  'https://storage.googleapis.com/tfjs-models/tfjs/mobilenet_v1_0.25_224/model.json';

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Tiempo de espera agotado (${label})`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function isFiniteArray(arr) {
  if (!arr || !arr.length) return false;
  for (let i = 0; i < arr.length; i++) {
    if (!Number.isFinite(arr[i])) return false;
  }
  return true;
}

function hasSignal(arr) {
  if (!arr || !arr.length) return false;
  let maxAbs = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = Math.abs(arr[i]);
    if (v > maxAbs) maxAbs = v;
  }
  return maxAbs > 1e-6;
}

function l2Normalize(arr) {
  let sumSq = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = Number.isFinite(arr[i]) ? arr[i] : 0;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq) || 1;
  const out = new Float32Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const v = Number.isFinite(arr[i]) ? arr[i] : 0;
    out[i] = v / norm;
  }
  return out;
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToArrayBuffer(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

class VisionEngine {
  constructor() {
    this.backboneType = null; // 'mobilenet_v2_gcs' | 'mobilenet_v1_gcs' | 'local_cnn'
    this.backboneLabel = 'MobileNet v2';
    this.graphBackbone = null;
    this.layerBackbone = null;
    this.classifier = null;
    this.embeddingSize = 1280;
    this.ready = false;
    this.backend = 'unknown';
    this.smoothedProbs = null;
    this.classMeta = [];
  }

  async init({ onProgress = null } = {}) {
    if (this.ready) {
      return {
        backend: this.backend,
        embeddingSize: this.embeddingSize,
        backboneLabel: this.backboneLabel,
      };
    }

    if (!window.tf) {
      throw new Error('No se pudo cargar TensorFlow.js desde el CDN. Verifica tu conexión a internet.');
    }

    onProgress?.('Iniciando TensorFlow.js...', 5);

    // Avoid float16 NaN corruption on mobile GPUs that lack float32 render textures
    try {
      window.tf.env().set('WEBGL_FORCE_F16_TEXTURES', false);
    } catch {}

    await window.tf.ready();
    this.backend = window.tf.getBackend();

    if (this.backend === 'webgl') {
      try {
        const float32Capable = window.tf.env().getBool('WEBGL_RENDER_FLOAT32_CAPABLE');
        if (!float32Capable) {
          console.warn('[VisionEngine] Mobile WebGL lacks float32 textures — switching to CPU for NaN-free accuracy.');
          await window.tf.setBackend('cpu');
          await window.tf.ready();
          this.backend = window.tf.getBackend();
        }
      } catch {}
    }

    // Tier 1: Direct GCS MobileNet v2 (4 shards, CORS *, zero tfhub redirects)
    try {
      onProgress?.('Descargando MobileNet v2 (0%)...', 10);
      const graphModel = await withTimeout(
        window.tf.loadGraphModel(MOBILENET_V2_GCS_URL, {
          onProgress: (fraction) => {
            const pct = Math.min(99, Math.round(fraction * 100));
            onProgress?.(`Descargando MobileNet v2 (${pct}%)...`, 10 + Math.round(pct * 0.75));
          },
        }),
        22000,
        'MobileNet v2'
      );

      this.graphBackbone = graphModel;
      this.backboneType = 'mobilenet_v2_gcs';
      this.backboneLabel = 'MobileNet v2';
      onProgress?.('Verificando red neuronal...', 92);
      await this._warmUpWithBackendFallback();
      this.ready = true;
      onProgress?.('IA lista', 100);
      return {
        backend: this.backend,
        embeddingSize: this.embeddingSize,
        backboneLabel: this.backboneLabel,
      };
    } catch (errV2) {
      console.warn('[VisionEngine] MobileNet v2 GCS fallback triggered:', errV2);
      this._disposeBackbone();
    }

    // Tier 2: Direct GCS MobileNet v1 0.25 (~1.9 MB)
    try {
      onProgress?.('Probando MobileNet ligero (0%)...', 15);
      const fullV1 = await withTimeout(
        window.tf.loadLayersModel(MOBILENET_V1_LIGHT_GCS_URL, {
          onProgress: (fraction) => {
            const pct = Math.min(99, Math.round(fraction * 100));
            onProgress?.(`Descargando MobileNet ligero (${pct}%)...`, 15 + Math.round(pct * 0.7));
          },
        }),
        20000,
        'MobileNet v1 ligero'
      );

      const gapLayer = fullV1.getLayer('global_average_pooling2d_1');
      this.layerBackbone = window.tf.model({
        inputs: fullV1.inputs,
        outputs: gapLayer.output,
      });
      this.backboneType = 'mobilenet_v1_gcs';
      this.backboneLabel = 'MobileNet v1 Lite';
      onProgress?.('Verificando red ligera...', 92);
      await this._warmUpWithBackendFallback();
      this.ready = true;
      onProgress?.('IA lista', 100);
      return {
        backend: this.backend,
        embeddingSize: this.embeddingSize,
        backboneLabel: this.backboneLabel,
      };
    } catch (errV1) {
      console.warn('[VisionEngine] MobileNet v1 fallback triggered:', errV1);
      this._disposeBackbone();
    }

    // Tier 3: Instant Offline Local CNN Feature Extractor
    onProgress?.('Activando red CNN local rápida...', 85);
    this._buildLocalCnnBackbone();
    await this._warmUpWithBackendFallback();
    this.ready = true;
    onProgress?.('IA local lista', 100);
    return {
      backend: this.backend,
      embeddingSize: this.embeddingSize,
      backboneLabel: this.backboneLabel,
    };
  }

  _buildLocalCnnBackbone() {
    const model = window.tf.sequential();
    model.add(
      window.tf.layers.conv2d({
        inputShape: [64, 64, 3],
        filters: 16,
        kernelSize: 5,
        strides: 2,
        activation: 'relu',
        kernelInitializer: 'glorotUniform',
      })
    );
    model.add(window.tf.layers.maxPooling2d({ poolSize: 2, strides: 2 }));
    model.add(
      window.tf.layers.conv2d({
        filters: 32,
        kernelSize: 3,
        strides: 2,
        activation: 'relu',
        kernelInitializer: 'glorotUniform',
      })
    );
    model.add(window.tf.layers.maxPooling2d({ poolSize: 2, strides: 2 }));
    model.add(window.tf.layers.flatten());

    this.layerBackbone = model;
    this.backboneType = 'local_cnn';
    this.backboneLabel = 'CNN Local';
  }

  _disposeBackbone() {
    if (this.graphBackbone) {
      try {
        this.graphBackbone.dispose();
      } catch {}
      this.graphBackbone = null;
    }
    if (this.layerBackbone) {
      try {
        this.layerBackbone.dispose();
      } catch {}
      this.layerBackbone = null;
    }
    this.backboneType = null;
  }

  async _warmUpWithBackendFallback() {
    const testCanvas = this._createTestPatternCanvas();
    try {
      const emb = this._inferRawEmbedding(testCanvas);
      if (!isFiniteArray(emb) || !hasSignal(emb)) {
        throw new Error('Backbone produced non-finite or zero embedding on current backend');
      }
      this.embeddingSize = emb.length;
    } catch (err) {
      console.warn('[VisionEngine] Warmup failed or produced NaN on WebGL, switching to CPU:', err);
      await window.tf.setBackend('cpu');
      await window.tf.ready();
      this.backend = window.tf.getBackend();
      const emb = this._inferRawEmbedding(testCanvas);
      if (!isFiniteArray(emb)) {
        throw new Error('La red produjo valores inválidos incluso en CPU.');
      }
      this.embeddingSize = emb.length;
    }
  }

  _createTestPatternCanvas() {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(0, 0, 96, 96);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(48, 48, 28, 0, Math.PI * 2);
    ctx.fill();
    return c;
  }

  _inferRawEmbedding(source) {
    return window.tf.tidy(() => {
      const pixels = window.tf.browser.fromPixels(source).toFloat();
      const targetSize = this.backboneType === 'local_cnn' ? 64 : 224;
      const resized = window.tf.image.resizeBilinear(pixels, [targetSize, targetSize], true);

      // MobileNet v2 SavedModel expects [0, 1]; Keras MobileNet v1 & local CNN expect [-1, 1]
      const normalized =
        this.backboneType === 'mobilenet_v2_gcs'
          ? resized.div(255.0).expandDims(0)
          : resized.div(127.5).sub(1.0).expandDims(0);

      let activation;
      if (this.backboneType === 'mobilenet_v2_gcs' && this.graphBackbone) {
        try {
          activation = this.graphBackbone.execute(normalized, MOBILENET_V2_EMBEDDING_NODE);
        } catch {
          activation = this.graphBackbone.predict(normalized);
        }
      } else if (this.layerBackbone) {
        activation = this.layerBackbone.predict(normalized);
      } else {
        throw new Error('Red base no inicializada.');
      }

      const tensor = Array.isArray(activation) ? activation[0] : activation;
      return tensor.flatten().dataSync();
    });
  }

  extractEmbedding(source) {
    if (!this.ready) {
      throw new Error('El motor neuronal aún no está listo.');
    }
    const raw = this._inferRawEmbedding(source);
    if (!isFiniteArray(raw)) {
      throw new Error('El cuadro de cámara devolvió valores inválidos. Reintenta capturar.');
    }
    return l2Normalize(raw);
  }

  _isClassifierHealthy(model) {
    try {
      const weights = model.getWeights();
      for (const w of weights) {
        const vals = w.dataSync();
        if (!isFiniteArray(vals)) return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Trains a deep classifier head on captured class embeddings with NaN-safe Adam epsilon=1e-4.
   */
  async train(classes, { epochs = 20, learningRate = 0.001, batchSize = 16, onEpochEnd = null } = {}) {
    if (!this.ready) {
      throw new Error('Espera a que la red base termine de cargar.');
    }

    const activeClasses = classes.filter((c) => c.samples.length > 0);
    if (activeClasses.length < 2) {
      throw new Error('Necesitas al menos 2 clases con muestras para entrenar.');
    }

    const allSamples = [];
    activeClasses.forEach((cls, classIndex) => {
      cls.samples.forEach((s) => {
        if (s.embedding && isFiniteArray(s.embedding)) {
          allSamples.push({ embedding: s.embedding, label: classIndex });
        }
      });
    });

    if (allSamples.length < 4) {
      throw new Error('Captura al menos 4 muestras válidas en total antes de entrenar.');
    }

    // Fisher-Yates shuffle
    for (let i = allSamples.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [allSamples[i], allSamples[j]] = [allSamples[j], allSamples[i]];
    }

    const numSamples = allSamples.length;
    const numClasses = activeClasses.length;
    const embSize = allSamples[0].embedding.length;
    this.embeddingSize = embSize;

    const xFlat = new Float32Array(numSamples * embSize);
    const yLabels = new Int32Array(numSamples);

    for (let i = 0; i < numSamples; i++) {
      xFlat.set(allSamples[i].embedding, i * embSize);
      yLabels[i] = allSamples[i].label;
    }

    const xs = window.tf.tensor2d(xFlat, [numSamples, embSize]);
    const yIdx = window.tf.tensor1d(yLabels, 'int32');
    const ys = window.tf.oneHot(yIdx, numClasses);
    yIdx.dispose();

    if (this.classifier) {
      this.classifier.dispose();
      this.classifier = null;
    }

    const model = window.tf.sequential();
    model.add(
      window.tf.layers.dense({
        inputShape: [embSize],
        units: 128,
        activation: 'relu',
        kernelInitializer: 'glorotUniform',
        useBias: true,
      })
    );
    model.add(window.tf.layers.dropout({ rate: 0.2 }));
    model.add(
      window.tf.layers.dense({
        units: numClasses,
        activation: 'softmax',
        kernelInitializer: 'glorotUniform',
        useBias: true,
      })
    );

    // Explicit epsilon=1e-4 prevents float16 underflow/division-by-zero NaN on mobile GPUs
    model.compile({
      optimizer: window.tf.train.adam(learningRate, 0.9, 0.999, 1e-4),
      loss: 'categoricalCrossentropy',
      metrics: ['accuracy'],
    });

    const effectiveBatchSize = Math.max(2, Math.min(batchSize, Math.floor(numSamples / 2) || 2));
    const history = { loss: [], acc: [] };
    let nanDetected = false;

    try {
      await model.fit(xs, ys, {
        epochs,
        batchSize: effectiveBatchSize,
        shuffle: true,
        callbacks: {
          onEpochEnd: async (epoch, logs) => {
            const loss = Number(logs.loss);
            const acc = Number(logs.acc ?? logs.accuracy ?? 0);
            if (!Number.isFinite(loss) || !Number.isFinite(acc)) {
              nanDetected = true;
              model.stopTraining = true;
              return;
            }
            history.loss.push(loss);
            history.acc.push(acc);
            if (onEpochEnd) {
              onEpochEnd({ epoch: epoch + 1, totalEpochs: epochs, loss, acc, history });
            }
            await window.tf.nextFrame();
          },
        },
      });
    } finally {
      xs.dispose();
      ys.dispose();
    }

    if (nanDetected || !this._isClassifierHealthy(model)) {
      model.dispose();
      // Retry cleanly on CPU float32 if mobile WebGL still overflowed
      if (this.backend !== 'cpu') {
        console.warn('[VisionEngine] Training hit NaN on WebGL; switching to CPU float32 and retrying...');
        await window.tf.setBackend('cpu');
        await window.tf.ready();
        this.backend = window.tf.getBackend();
        return this.train(classes, { epochs, learningRate, batchSize, onEpochEnd });
      }
      throw new Error('Inestabilidad numérica durante el entrenamiento. Reduce el Learning Rate e intenta de nuevo.');
    }

    this.classifier = model;
    this.smoothedProbs = null;
    this.classMeta = activeClasses.map((c) => ({ id: c.id, name: c.name, color: c.color }));

    return {
      classMeta: this.classMeta,
      history,
      finalLoss: history.loss[history.loss.length - 1] ?? 0,
      finalAcc: history.acc[history.acc.length - 1] ?? 0,
    };
  }

  hasTrainedModel() {
    return Boolean(this.classifier && this.classMeta.length >= 2);
  }

  resetSmoothing() {
    this.smoothedProbs = null;
  }

  syncClassNames(classes) {
    if (!this.classMeta.length) return;
    this.classMeta = this.classMeta.map((m) => {
      const found = classes.find((c) => c.id === m.id);
      return found ? { ...m, name: found.name, color: found.color } : m;
    });
  }

  /**
   * Runs real-time inference on a video/canvas/image element with NaN protection.
   */
  predict(source, smoothingFactor = 0.35) {
    if (!this.ready || !this.classifier || !this.classMeta.length) {
      return null;
    }

    let normalized;
    try {
      normalized = this.extractEmbedding(source);
    } catch {
      return null;
    }

    if (normalized.length !== this.embeddingSize) {
      return null;
    }

    const probs = window.tf.tidy(() => {
      const input = window.tf.tensor2d(normalized, [1, this.embeddingSize]);
      const output = this.classifier.predict(input);
      return Array.from(output.dataSync());
    });

    if (!isFiniteArray(probs)) {
      this.smoothedProbs = null;
      return null;
    }

    const alpha = Math.max(0, Math.min(0.85, smoothingFactor));
    if (!this.smoothedProbs || this.smoothedProbs.length !== probs.length || !isFiniteArray(this.smoothedProbs)) {
      this.smoothedProbs = probs.slice();
    } else {
      for (let i = 0; i < probs.length; i++) {
        this.smoothedProbs[i] = alpha * this.smoothedProbs[i] + (1 - alpha) * probs[i];
      }
    }

    let bestIdx = 0;
    for (let i = 1; i < this.smoothedProbs.length; i++) {
      if (this.smoothedProbs[i] > this.smoothedProbs[bestIdx]) {
        bestIdx = i;
      }
    }

    const bestMeta = this.classMeta[bestIdx];
    const probabilities = this.classMeta.map((meta, idx) => ({
      id: meta.id,
      name: meta.name,
      color: meta.color,
      prob: Number.isFinite(this.smoothedProbs[idx]) ? this.smoothedProbs[idx] : 0,
    }));

    return {
      classId: bestMeta.id,
      className: bestMeta.name,
      color: bestMeta.color,
      confidence: Number.isFinite(this.smoothedProbs[bestIdx]) ? this.smoothedProbs[bestIdx] : 0,
      probabilities,
    };
  }

  async saveToBrowser(extraMetadata = {}) {
    if (!this.classifier || !this._isClassifierHealthy(this.classifier)) {
      throw new Error('No hay ningún modelo válido entrenado para guardar.');
    }
    await this.classifier.save(IDB_MODEL_URL);
    const meta = {
      savedAt: new Date().toISOString(),
      embeddingSize: this.embeddingSize,
      backboneType: this.backboneType,
      classMeta: this.classMeta,
      ...extraMetadata,
    };
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
    return meta;
  }

  async getBrowserSavedInfo() {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return null;
    try {
      const meta = JSON.parse(raw);
      if (meta.embeddingSize && this.ready && meta.embeddingSize !== this.embeddingSize) {
        return null;
      }
      if (window.tf?.io?.listModels) {
        const models = await window.tf.io.listModels();
        if (!models[IDB_MODEL_URL]) return null;
      }
      return meta;
    } catch {
      return null;
    }
  }

  async loadFromBrowser() {
    const meta = await this.getBrowserSavedInfo();
    if (!meta) {
      throw new Error('No se encontró un modelo compatible guardado en este navegador.');
    }
    const loaded = await window.tf.loadLayersModel(IDB_MODEL_URL);
    if (!this._isClassifierHealthy(loaded)) {
      loaded.dispose();
      await this.deleteFromBrowser();
      throw new Error('El modelo previo tenía pesos dañados (NaN) y fue limpiado. Vuelve a entrenar.');
    }
    if (this.classifier) this.classifier.dispose();
    this.classifier = loaded;
    this.embeddingSize = meta.embeddingSize || this.embeddingSize;
    this.classMeta = meta.classMeta || [];
    this.smoothedProbs = null;
    return meta;
  }

  async deleteFromBrowser() {
    localStorage.removeItem(META_STORAGE_KEY);
    try {
      if (window.tf?.io?.removeModel) {
        await window.tf.io.removeModel(IDB_MODEL_URL);
      }
    } catch {}
  }

  async exportToJsonBundle(extraMetadata = {}) {
    if (!this.classifier || !this._isClassifierHealthy(this.classifier)) {
      throw new Error('Entrena un modelo válido antes de exportarlo.');
    }
    let capturedArtifacts = null;
    await this.classifier.save(
      window.tf.io.withSaveHandler(async (artifacts) => {
        capturedArtifacts = artifacts;
        return { modelArtifactsInfo: { dateSaved: new Date(), modelTopologyType: 'JSON' } };
      })
    );

    const weightBuffer = Array.isArray(capturedArtifacts.weightData)
      ? await new Blob(capturedArtifacts.weightData).arrayBuffer()
      : capturedArtifacts.weightData;

    return {
      format: 'camvision-studio-v1',
      exportedAt: new Date().toISOString(),
      embeddingSize: this.embeddingSize,
      backboneType: this.backboneType,
      classMeta: this.classMeta,
      metadata: extraMetadata,
      modelArtifacts: {
        modelTopology: capturedArtifacts.modelTopology,
        weightSpecs: capturedArtifacts.weightSpecs,
        weightDataBase64: arrayBufferToBase64(weightBuffer),
      },
    };
  }

  async importFromJsonBundle(bundle) {
    if (!bundle || bundle.format !== 'camvision-studio-v1' || !bundle.modelArtifacts) {
      throw new Error('Archivo inválido. Debe ser un modelo exportado por CamVision Studio (.json).');
    }
    const { modelTopology, weightSpecs, weightDataBase64 } = bundle.modelArtifacts;
    const weightData = base64ToArrayBuffer(weightDataBase64);

    const loaded = await window.tf.loadLayersModel(
      window.tf.io.fromMemory({ modelTopology, weightSpecs, weightData })
    );
    if (!this._isClassifierHealthy(loaded)) {
      loaded.dispose();
      throw new Error('El archivo importado contiene pesos inválidos (NaN).');
    }

    if (this.classifier) this.classifier.dispose();
    this.classifier = loaded;
    this.embeddingSize = bundle.embeddingSize || this.embeddingSize;
    this.classMeta = bundle.classMeta || [];
    this.smoothedProbs = null;
    return bundle;
  }

  disposeClassifier() {
    if (this.classifier) {
      this.classifier.dispose();
      this.classifier = null;
    }
    this.classMeta = [];
    this.smoothedProbs = null;
  }
}

export const visionEngine = new VisionEngine();
