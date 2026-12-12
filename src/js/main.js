/**
 * CamVision Studio — Main Application Bootstrap
 * Orchestrates navigation, shared camera targets, TensorFlow.js lifecycle,
 * live inference loop, model persistence (IndexedDB + JSON export/import), and diagnostics.
 */

import { store, createDefaultMappings } from './state/store.js';
import { cameraManager, VIRTUAL_CARDS } from './camera/cameraManager.js';
import { icon } from './utils/icons.js';
import { visionEngine } from './ml/visionEngine.js';
import { initTrainerView } from './studio/trainerView.js';
import { initLiveView } from './studio/liveView.js';
import { initProgramView } from './studio/programView.js';
import { initCountView } from './studio/countView.js';
import { createSplash } from './studio/splash.js';

// --- Toast Utility ---
const toastContainer = document.getElementById('toastContainer');
function showToast(message, type = 'info', durationMs = 3400) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s';
    setTimeout(() => el.remove(), 260);
  }, durationMs);
}

// --- Tab Navigation ---
const navButtons = Array.from(document.querySelectorAll('[data-tab]'));
const viewPanels = {
  train: document.getElementById('view-train'),
  live: document.getElementById('view-live'),
  count: document.getElementById('view-count'),
  program: document.getElementById('view-program'),
  model: document.getElementById('view-model'),
};

function switchTab(tabName) {
  if (!viewPanels[tabName]) return;
  store.set({ activeTab: tabName }, 'tab-changed');
  Object.entries(viewPanels).forEach(([key, panel]) => {
    panel.classList.toggle('active', key === tabName);
  });
  navButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  // Auto-start live inference when entering Detectar or Programar with a trained model & active camera
  if ((tabName === 'live' || tabName === 'program') && visionEngine.hasTrainedModel() && cameraManager.isActive()) {
    if (!store.state.inferenceRunning) {
      startInferenceLoop();
    }
  }
}

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

// --- Shared Camera Targets Registration ---
cameraManager.registerTarget({
  video: document.getElementById('trainVideo'),
  canvas: document.getElementById('trainVirtualCanvas'),
  placeholder: document.getElementById('trainCameraPlaceholder'),
  virtualControls: document.getElementById('trainVirtualControls'),
});

cameraManager.registerTarget({
  video: document.getElementById('liveVideo'),
  canvas: document.getElementById('liveVirtualCanvas'),
  placeholder: document.getElementById('liveCameraPlaceholder'),
  virtualControls: document.getElementById('liveVirtualControls'),
});

cameraManager.registerTarget({
  video: document.getElementById('programVideo'),
  canvas: document.getElementById('programVirtualCanvas'),
  placeholder: document.getElementById('programCameraPlaceholder'),
  virtualControls: document.getElementById('programVirtualControls'),
});

// Render Virtual Camera card buttons across all 3 views
function renderVirtualCardBars() {
  const bars = document.querySelectorAll('[data-virtual-bar]');
  bars.forEach((bar) => {
    bar.innerHTML = VIRTUAL_CARDS.map(
      (c) => `
      <button type="button" class="virtual-card-btn ${cameraManager.virtualCardId === c.id ? 'active' : ''}" data-vcard="${c.id}">
        ${icon(c.icon)}<span>${c.label}</span>
      </button>
    `
    ).join('');
  });
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-vcard]');
  if (!btn) return;
  cameraManager.setVirtualCard(btn.dataset.vcard);
  renderVirtualCardBars();
});

// --- Camera Controls Wiring ---
const cameraModePill = document.getElementById('cameraModePill');
const cameraModeText = document.getElementById('cameraModeText');
const cameraSelectTrain = document.getElementById('cameraSelectTrain');

async function handleStartWebcam() {
  try {
    await cameraManager.startWebcam();
    showToast('Cámara activada correctamente.', 'ok');
  } catch (err) {
    console.error('Camera start failed:', err);
    const reason =
      err.name === 'NotAllowedError'
        ? 'Permiso de cámara denegado. Habilítalo en la barra de direcciones o usa Cámara Virtual.'
        : err.name === 'NotFoundError'
          ? 'No se detectó cámara física. Puedes usar Cámara Virtual o subir fotos.'
          : err.message;
    showToast(reason, 'warn', 5000);
  }
}

['btnStartCameraTrain', 'btnStartCameraLive', 'btnStartCameraProgram'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', handleStartWebcam);
});

['btnStartVirtualTrain', 'btnStartVirtualLive', 'btnStartVirtualProgram', 'btnToggleVirtualTrain'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', () => {
    cameraManager.startVirtualCamera();
    renderVirtualCardBars();
    showToast('Cámara Virtual activada. Selecciona tarjetas para entrenar y probar.', 'info');
  });
});

['btnToggleCamTrain', 'btnSwitchCamLive', 'btnSwitchCamProgram'].forEach((id) => {
  document.getElementById(id)?.addEventListener('click', async () => {
    try {
      await cameraManager.toggleFacingMode();
      showToast(
        cameraManager.facingMode === 'user' ? 'Cámara frontal activada.' : 'Cámara trasera activada.',
        'info'
      );
    } catch (err) {
      showToast(`No se pudo cambiar de cámara: ${err.message}`, 'warn');
    }
  });
});

document.getElementById('btnMirrorTrain')?.addEventListener('click', () => {
  cameraManager.toggleMirror();
});

cameraSelectTrain?.addEventListener('change', async () => {
  const deviceId = cameraSelectTrain.value;
  if (!deviceId) return;
  try {
    await cameraManager.startWebcam({ deviceId });
    showToast('Cámara cambiada.', 'ok');
  } catch (err) {
    showToast(`No se pudo seleccionar la cámara: ${err.message}`, 'err');
  }
});

cameraManager.onChange((camState) => {
  renderVirtualCardBars();

  if (camState.mode === 'webcam') {
    cameraModePill.className = 'pill ok';
    cameraModeText.textContent = camState.facingMode === 'user' ? 'Frontal (En vivo)' : 'Trasera (En vivo)';
  } else if (camState.mode === 'virtual') {
    cameraModePill.className = 'pill info';
    cameraModeText.textContent = 'Cámara Virtual';
  } else if (camState.mode === 'photo') {
    cameraModePill.className = 'pill warn';
    cameraModeText.textContent = 'Foto estática';
  } else {
    cameraModePill.className = 'pill warn';
    cameraModeText.textContent = 'Sin iniciar';
  }

  // Update camera device selector
  if (cameraSelectTrain && camState.devices.length > 0) {
    cameraSelectTrain.innerHTML = camState.devices
      .map(
        (d, idx) =>
          `<option value="${d.deviceId}" ${d.deviceId === camState.selectedDeviceId ? 'selected' : ''}>${d.label || `Cámara ${idx + 1}`}</option>`
      )
      .join('');
  }
});

// --- Real-Time Inference Loop ---
let inferenceTimer = null;
let fpsFrames = 0;
let fpsWindowStart = performance.now();

function startInferenceLoop() {
  if (store.state.inferenceRunning) return;
  if (!visionEngine.hasTrainedModel()) return;

  store.set({ inferenceRunning: true }, 'inference-state');
  visionEngine.resetSmoothing();
  fpsFrames = 0;
  fpsWindowStart = performance.now();

  const step = () => {
    if (!store.state.inferenceRunning) return;
    const src = cameraManager.getFrameSource();
    if (src && visionEngine.hasTrainedModel()) {
      try {
        const pred = visionEngine.predict(src, store.state.smoothingFactor);
        if (pred) {
          store.set({ lastPrediction: pred }, 'prediction');
        }
        fpsFrames += 1;
        const now = performance.now();
        if (now - fpsWindowStart >= 750) {
          const fps = Math.round((fpsFrames * 1000) / (now - fpsWindowStart));
          store.emit('fps', fps);
          fpsFrames = 0;
          fpsWindowStart = now;
        }
      } catch (err) {
        console.warn('Inference frame error:', err);
      }
    }
    // ~15-20 Hz keeps mobile thermals cool while feeling instant
    inferenceTimer = setTimeout(() => requestAnimationFrame(step), 55);
  };

  requestAnimationFrame(step);
}

function stopInferenceLoop() {
  store.set({ inferenceRunning: false }, 'inference-state');
  if (inferenceTimer) {
    clearTimeout(inferenceTimer);
    inferenceTimer = null;
  }
}

// --- Model Persistence (IndexedDB + Portable JSON Export/Import) ---
const storageStatusText = document.getElementById('storageStatusText');
const btnSaveLocal = document.getElementById('btnSaveLocal');
const btnLoadLocal = document.getElementById('btnLoadLocal');
const btnDeleteLocal = document.getElementById('btnDeleteLocal');
const btnExportModel = document.getElementById('btnExportModel');
const inputImportModel = document.getElementById('inputImportModel');

async function refreshStorageStatus() {
  const info = await visionEngine.getBrowserSavedInfo();
  if (info) {
    const dt = new Date(info.savedAt).toLocaleString('es-ES');
    const names = (info.classMeta || []).map((c) => c.name).join(', ');
    storageStatusText.innerHTML = `✅ <strong>Modelo guardado</strong> (${dt})<br/>Clases: ${names}`;
    btnLoadLocal.disabled = false;
    btnDeleteLocal.disabled = false;
  } else {
    storageStatusText.textContent = 'No hay ningún modelo guardado localmente todavía.';
    btnLoadLocal.disabled = true;
    btnDeleteLocal.disabled = true;
  }
}

function applyRestoredMetadata(classMeta = [], extra = {}) {
  if (classMeta.length >= 2) {
    store.state.classes = classMeta.map((m) => ({
      id: m.id,
      name: m.name,
      color: m.color,
      samples: [],
    }));
    store.state.trainedClassIds = classMeta.map((m) => m.id);
    store.state.trainedClassNames = classMeta.map((m) => m.name);
    store.state.trainedClassColors = classMeta.map((m) => m.color);
    store.state.modelTrained = true;
    store.state.classMappings = extra.classMappings || createDefaultMappings(store.state.classes);
    if (Array.isArray(extra.programBlocks) && extra.programBlocks.length) {
      store.state.programBlocks = extra.programBlocks;
    }
    if (extra.lastMetrics) {
      store.state.lastMetrics = extra.lastMetrics;
    }
    store.emit('classes-changed');
    store.emit('model-changed');
  }
}

btnSaveLocal.addEventListener('click', async () => {
  try {
    await visionEngine.saveToBrowser({
      lastMetrics: store.state.lastMetrics,
      classMappings: store.state.classMappings,
      programBlocks: store.state.programBlocks,
    });
    await refreshStorageStatus();
    showToast('Modelo, clases y programa guardados en el navegador.', 'ok');
  } catch (err) {
    showToast(err.message, 'warn');
  }
});

btnLoadLocal.addEventListener('click', async () => {
  try {
    const meta = await visionEngine.loadFromBrowser();
    applyRestoredMetadata(meta.classMeta, meta);
    showToast(`Modelo restaurado (${meta.classMeta.length} clases). ¡Listo para detectar!`, 'ok');
  } catch (err) {
    showToast(err.message, 'err');
  }
});

btnDeleteLocal.addEventListener('click', async () => {
  await visionEngine.deleteFromBrowser();
  await refreshStorageStatus();
  showToast('Modelo eliminado del almacenamiento local.', 'info');
});

btnExportModel.addEventListener('click', async () => {
  try {
    const bundle = await visionEngine.exportToJsonBundle({
      lastMetrics: store.state.lastMetrics,
      classMappings: store.state.classMappings,
      programBlocks: store.state.programBlocks,
    });
    const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `camvision-model-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Archivo portable .json exportado correctamente.', 'ok');
  } catch (err) {
    showToast(err.message, 'warn');
  }
});

inputImportModel.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const bundle = JSON.parse(text);
    const imported = await visionEngine.importFromJsonBundle(bundle);
    applyRestoredMetadata(imported.classMeta, imported.metadata || {});
    // Also persist locally so it survives reload
    await visionEngine.saveToBrowser(imported.metadata || {});
    await refreshStorageStatus();
    showToast(`Modelo importado (${imported.classMeta.length} clases).`, 'ok');
  } catch (err) {
    showToast(`Error al importar modelo: ${err.message}`, 'err');
  } finally {
    inputImportModel.value = '';
  }
});

// --- Environment & HTTPS Diagnostics ---
function renderEnvDiagnostics() {
  const secure = cameraManager.isSecureContextForCamera();
  const hasMedia = Boolean(navigator.mediaDevices?.getUserMedia);
  const banner = document.getElementById('securityBanner');

  if (!secure) {
    banner.classList.remove('hidden');
  }
  document.getElementById('dismissSecurityBanner')?.addEventListener('click', () => {
    banner.classList.add('hidden');
  });

  const diagEl = document.getElementById('envDiagnostics');
  if (diagEl) {
    diagEl.innerHTML = [
      `URL actual: ${window.location.origin}`,
      `Contexto seguro (HTTPS/localhost): ${secure ? '✅ SÍ' : '⚠️ NO (cámara bloqueada en móvil)'}`,
      `API getUserMedia: ${hasMedia ? '✅ Disponible' : '❌ No disponible'}`,
      `Backend IA: ${store.state.aiBackend}`,
      `Viewport: ${window.innerWidth}×${window.innerHeight}px`,
    ].join('<br/>');
  }
}

// --- Initialize Views & AI Engine ---
initTrainerView({ showToast, onModelSaved: refreshStorageStatus });
initLiveView({ showToast, switchTab, startInferenceLoop, stopInferenceLoop });
initProgramView({ showToast, startInferenceLoop });
// Preload screen: follows the YOLO11n load started by the landing tab (Detectar).
const splash = createSplash({ onSkip: () => switchTab('train') });
const countView = initCountView({
  showToast,
  onDetectorProgress: splash.progress,
  onDetectorReady: splash.done,
  onDetectorError: splash.fail,
});
splash.setRetry(() => countView.loadDetector().catch(() => {}));
renderVirtualCardBars();
renderEnvDiagnostics();
// Sync the initial tab (person detection is the landing page) so its detector starts preloading.
switchTab(store.state.activeTab);

const aiStatusPill = document.getElementById('aiStatusPill');
const aiStatusText = document.getElementById('aiStatusText');
const trainStatusLabel = document.getElementById('trainStatusLabel');

async function bootAI() {
  try {
    aiStatusText.textContent = 'Cargando MobileNet...';
    const info = await visionEngine.init({
      onProgress: (msg) => {
        aiStatusText.textContent = msg;
        if (trainStatusLabel && !store.state.aiReady) {
          trainStatusLabel.textContent = msg;
        }
      },
    });
    store.set({ aiReady: true, aiBackend: `${info.backboneLabel} · ${info.backend}` }, 'ai-ready');
    aiStatusPill.className = 'pill ok';
    aiStatusText.textContent = `${info.backboneLabel} (${info.backend.toUpperCase()})`;
    renderEnvDiagnostics();
    await refreshStorageStatus();

    // Auto-restore previously saved model if present
    const saved = await visionEngine.getBrowserSavedInfo();
    if (saved) {
      try {
        const meta = await visionEngine.loadFromBrowser();
        applyRestoredMetadata(meta.classMeta, meta);
        showToast(`Modelo previo restaurado automáticamente (${meta.classMeta.length} clases).`, 'ok');
      } catch (e) {
        console.warn('Could not auto-restore saved model:', e);
      }
    }
  } catch (err) {
    console.error('AI Boot Error:', err);
    aiStatusPill.className = 'pill err';
    aiStatusText.textContent = 'Error IA';
    if (trainStatusLabel) {
      trainStatusLabel.textContent = `Error al cargar IA: ${err.message}`;
    }
    showToast(err.message, 'err', 7000);
  }
}

bootAI();
