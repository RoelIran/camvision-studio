/**
 * LiveView: Mobile-optimized real-time camera inference HUD + probability bars
 * + static photo testing + audio/speech feedback.
 */

import { store } from '../state/store.js';
import { cameraManager } from '../camera/cameraManager.js';
import { visionEngine } from '../ml/visionEngine.js';
import { speakLabel } from '../utils/audio.js';

export function initLiveView({ showToast, switchTab, startInferenceLoop, stopInferenceLoop }) {
  const btnToggleInference = document.getElementById('btnToggleInference');
  const liveReticle = document.getElementById('liveReticle');
  const liveFpsChip = document.getElementById('liveFpsChip');
  const liveStateChip = document.getElementById('liveStateChip');
  const livePredLabel = document.getElementById('livePredLabel');
  const livePredConf = document.getElementById('livePredConf');
  const liveProbList = document.getElementById('liveProbList');

  const liveThresholdSlider = document.getElementById('liveThresholdSlider');
  const liveThresholdVal = document.getElementById('liveThresholdVal');
  const liveSmoothSlider = document.getElementById('liveSmoothSlider');
  const liveSmoothVal = document.getElementById('liveSmoothVal');
  const toggleVoiceFeedback = document.getElementById('toggleVoiceFeedback');

  const inputTestImageLive = document.getElementById('inputTestImageLive');
  const btnResumeCameraFromPhoto = document.getElementById('btnResumeCameraFromPhoto');
  const btnGoToProgramFromLive = document.getElementById('btnGoToProgramFromLive');

  liveThresholdSlider.addEventListener('input', () => {
    const val = parseInt(liveThresholdSlider.value, 10);
    liveThresholdVal.textContent = `${val}%`;
    store.set({ confidenceThreshold: val / 100 }, 'threshold-changed');
  });

  liveSmoothSlider.addEventListener('input', () => {
    const val = parseInt(liveSmoothSlider.value, 10);
    liveSmoothVal.textContent = `${val}%`;
    store.set({ smoothingFactor: val / 100 }, 'smoothing-changed');
  });

  toggleVoiceFeedback.addEventListener('change', () => {
    store.set({ voiceFeedback: toggleVoiceFeedback.checked }, 'voice-changed');
  });

  btnToggleInference.addEventListener('click', () => {
    if (store.state.inferenceRunning) {
      stopInferenceLoop();
    } else {
      if (!visionEngine.hasTrainedModel()) {
        showToast('Primero entrena o carga un modelo en la pestaña "Entrenar" o "Modelo".', 'warn');
        return;
      }
      if (!cameraManager.isActive()) {
        showToast('Activa la cámara o Cámara Virtual para iniciar la detección.', 'warn');
        return;
      }
      startInferenceLoop();
    }
  });

  inputTestImageLive.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await cameraManager.showUploadedPhoto(file);
      btnResumeCameraFromPhoto.classList.remove('hidden');
      if (visionEngine.hasTrainedModel()) {
        visionEngine.resetSmoothing();
        const pred = visionEngine.predict(cameraManager.getFrameSource(), 0);
        if (pred) {
          store.set({ lastPrediction: pred }, 'prediction');
          showToast(`Imagen analizada: ${pred.className} (${Math.round(pred.confidence * 100)}%)`, 'ok');
        }
      } else {
        showToast('Imagen cargada. Entrena o importa un modelo para clasificarla.', 'info');
      }
    } catch (err) {
      showToast(`No se pudo cargar la imagen: ${err.message}`, 'err');
    } finally {
      inputTestImageLive.value = '';
    }
  });

  btnResumeCameraFromPhoto.addEventListener('click', async () => {
    btnResumeCameraFromPhoto.classList.add('hidden');
    try {
      await cameraManager.startWebcam();
    } catch {
      cameraManager.startVirtualCamera();
    }
  });

  btnGoToProgramFromLive.addEventListener('click', () => {
    switchTab('program');
  });

  function renderProbBars(probabilities = []) {
    if (!probabilities.length) {
      liveProbList.innerHTML =
        '<p style="color:var(--text-muted); font-size:0.86rem; margin:0;">Entrena o carga un modelo para ver las probabilidades en vivo.</p>';
      return;
    }

    // Create or update smoothly in place
    if (liveProbList.children.length !== probabilities.length) {
      liveProbList.innerHTML = probabilities
        .map(
          (p) => `
          <div class="prob-row" data-prob-id="${p.id}">
            <div class="prob-meta">
              <span class="prob-name">${p.name}</span>
              <span class="prob-pct" style="font-family:var(--font-mono);">0%</span>
            </div>
            <div class="prob-bar-bg">
              <div class="prob-bar-fill" style="width:0%; background:${p.color};"></div>
            </div>
          </div>
        `
        )
        .join('');
    }

    probabilities.forEach((p, idx) => {
      const row = liveProbList.children[idx];
      if (!row) return;
      const pct = Math.round(p.prob * 100);
      row.querySelector('.prob-name').textContent = p.name;
      row.querySelector('.prob-pct').textContent = `${pct}%`;
      const fill = row.querySelector('.prob-bar-fill');
      fill.style.width = `${pct}%`;
      fill.style.background = p.color;
    });
  }

  function updateInferenceButton() {
    if (store.state.inferenceRunning) {
      btnToggleInference.textContent = '⏸ Pausar Detección';
      btnToggleInference.className = 'btn btn-danger btn-sm';
      liveStateChip.textContent = 'Detectando en vivo';
    } else {
      btnToggleInference.textContent = '▶ Iniciar Detección';
      btnToggleInference.className = 'btn btn-primary btn-sm';
      liveStateChip.textContent = visionEngine.hasTrainedModel() ? 'En espera' : 'Sin modelo';
    }
  }

  store.on('inference-state', updateInferenceButton);
  store.on('fps', (fps) => {
    liveFpsChip.textContent = `${fps} FPS`;
  });

  store.on('prediction', (pred) => {
    if (!pred) return;
    const pct = Math.round(pred.confidence * 100);
    const passes = pred.confidence >= store.state.confidenceThreshold;

    renderProbBars(pred.probabilities);
    livePredConf.textContent = `${pct}%`;

    if (passes) {
      livePredLabel.textContent = pred.className;
      livePredLabel.style.color = pred.color;
      liveReticle.classList.add('detected');
      liveReticle.style.borderColor = pred.color;
      if (store.state.voiceFeedback && store.state.activeTab === 'live') {
        speakLabel(pred.className);
      }
    } else {
      livePredLabel.textContent = `Baja confianza (${pred.className})`;
      livePredLabel.style.color = '#94a3b8';
      liveReticle.classList.remove('detected');
      liveReticle.style.borderColor = 'rgba(56, 189, 248, 0.45)';
    }
  });

  store.on('model-changed', () => {
    updateInferenceButton();
    if (!visionEngine.hasTrainedModel()) {
      renderProbBars([]);
      livePredLabel.textContent = 'Sin detección';
      livePredConf.textContent = '0%';
    } else {
      renderProbBars(
        visionEngine.classMeta.map((m) => ({ id: m.id, name: m.name, color: m.color, prob: 0 }))
      );
    }
  });

  updateInferenceButton();
}
