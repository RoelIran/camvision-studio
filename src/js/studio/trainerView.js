/**
 * TrainerView: Manages class creation, burst camera capture, image uploads,
 * deep transfer learning execution, and real-time loss/accuracy plotting.
 */

import { store, CLASS_PALETTE, createDefaultMappings } from '../state/store.js';
import { cameraManager, VIRTUAL_CARDS } from '../camera/cameraManager.js';
import { visionEngine } from '../ml/visionEngine.js';
import { drawTrainingChart } from '../utils/chart.js';
import { playShutterClick, playSuccessChime } from '../utils/audio.js';
import { icon } from '../utils/icons.js';

/** Samples a class needs before it counts toward training (same rule as the train button). */
const MIN_SAMPLES_PER_CLASS = 2;

/**
 * Explains why training is not available yet, or returns null when it is.
 * @param {Array<{name:string, samples:Array}>} classes
 */
export function trainingBlockReason(classes, { aiReady = true, isTraining = false } = {}) {
  if (!aiReady) return 'Cargando la red base MobileNet v2…';
  if (isTraining) return null;
  const ready = classes.filter((c) => c.samples.length >= MIN_SAMPLES_PER_CLASS);
  if (ready.length >= 2) return null;
  const missing = classes
    .filter((c) => c.samples.length < MIN_SAMPLES_PER_CLASS)
    .map((c) => `“${c.name}” (${c.samples.length} de ${MIN_SAMPLES_PER_CLASS})`);
  const need = 2 - ready.length;
  return `Falta: ${need === 1 ? 'una clase más' : '2 clases'} con al menos ${MIN_SAMPLES_PER_CLASS} fotos. Sin fotos suficientes: ${missing.join(', ')}.`;
}

export function initTrainerView({ showToast, onModelSaved }) {
  const classListContainer = document.getElementById('classListContainer');
  const btnAddClass = document.getElementById('btnAddClass');
  const btnResetAllClasses = document.getElementById('btnResetAllClasses');
  const btnTrainModel = document.getElementById('btnTrainModel');
  const btnQuickDemo = document.getElementById('btnQuickDemo');

  const inputEpochs = document.getElementById('inputEpochs');
  const lblEpochs = document.getElementById('lblEpochs');
  const inputLR = document.getElementById('inputLR');

  const trainStatusLabel = document.getElementById('trainStatusLabel');
  const trainEpochLabel = document.getElementById('trainEpochLabel');
  const trainProgressFill = document.getElementById('trainProgressFill');
  const metricLoss = document.getElementById('metricLoss');
  const metricAcc = document.getElementById('metricAcc');
  const metricSamples = document.getElementById('metricSamples');
  const trainingChart = document.getElementById('trainingChart');
  const modelReadyPill = document.getElementById('modelReadyPill');
  const modelReadyText = document.getElementById('modelReadyText');
  const trainSteps = document.getElementById('trainSteps');

  let burstInterval = null;
  let activeBurstBtn = null;

  inputEpochs.addEventListener('input', () => {
    lblEpochs.textContent = inputEpochs.value;
  });

  function stopBurstCapture() {
    if (burstInterval) {
      clearInterval(burstInterval);
      burstInterval = null;
    }
    if (activeBurstBtn) {
      activeBurstBtn.classList.remove('capturing');
      activeBurstBtn = null;
    }
  }

  window.addEventListener('pointerup', stopBurstCapture);
  window.addEventListener('pointercancel', stopBurstCapture);
  window.addEventListener('blur', stopBurstCapture);

  function captureSingleSample(classId) {
    if (!store.state.aiReady) {
      showToast('Espera un segundo mientras termina de cargar MobileNet.', 'warn');
      return false;
    }
    const src = cameraManager.getFrameSource();
    if (!src) {
      showToast('Primero activa la cámara o la Cámara Virtual.', 'warn');
      return false;
    }
    const cls = store.state.classes.find((c) => c.id === classId);
    if (!cls) return false;

    try {
      const embedding = visionEngine.extractEmbedding(src);
      const thumb = cameraManager.captureThumbnail(src, 72);
      cls.samples.push({ embedding, thumb });
      playShutterClick();
      updateClassCardUI(cls);
      updateTrainingReadiness();
      return true;
    } catch (err) {
      console.error(err);
      showToast(`Error al capturar muestra: ${err.message}`, 'err');
      return false;
    }
  }

  async function addUploadedImages(classId, files) {
    if (!store.state.aiReady) {
      showToast('Espera a que cargue MobileNet antes de subir imágenes.', 'warn');
      return;
    }
    const cls = store.state.classes.find((c) => c.id === classId);
    if (!cls || !files?.length) return;

    let added = 0;
    for (const file of files) {
      try {
        const canvas = await cameraManager.imageFileToCanvas(file);
        const embedding = visionEngine.extractEmbedding(canvas);
        const thumb = cameraManager.captureThumbnail(canvas, 72);
        cls.samples.push({ embedding, thumb });
        added += 1;
      } catch (err) {
        console.warn('Error cargando imagen', file.name, err);
      }
    }
    if (added > 0) {
      showToast(`Se agregaron ${added} ${added === 1 ? 'foto' : 'fotos'} a "${cls.name}".`, 'ok');
      updateClassCardUI(cls);
      updateTrainingReadiness();
    }
  }

  function updateClassCardUI(cls) {
    const card = classListContainer.querySelector(`[data-class-id="${cls.id}"]`);
    if (!card) return;
    const countEl = card.querySelector('.sample-count-badge');
    const strip = card.querySelector('.thumb-strip');
    if (countEl) {
      const n = cls.samples.length;
      const enough = n >= MIN_SAMPLES_PER_CLASS;
      countEl.innerHTML = `${n} ${n === 1 ? 'foto' : 'fotos'}${enough ? ` ${icon('check')}` : ''}`;
      countEl.classList.toggle('ok', enough);
      countEl.classList.toggle('low', !enough);
    }
    if (strip) {
      if (cls.samples.length === 0) {
        strip.innerHTML = '<span class="thumb-empty">Sin fotos aún: mantén presionado “Capturar” o sube fotos</span>';
      } else {
        const recent = cls.samples.slice(-18);
        strip.innerHTML = recent
          .map((s, idx) => `<img class="sample-thumb" src="${s.thumb}" alt="Muestra ${idx + 1}" />`)
          .join('');
        strip.scrollLeft = strip.scrollWidth;
      }
    }
  }

  function renderClasses() {
    classListContainer.innerHTML = '';
    const classes = store.state.classes;

    classes.forEach((cls) => {
      const card = document.createElement('div');
      card.className = 'class-card';
      card.dataset.classId = cls.id;
      card.style.setProperty('--class-color', cls.color);

      const safeName = escapeHtml(cls.name);
      card.innerHTML = `
        <div class="class-card-top">
          <span class="class-dot" aria-hidden="true"></span>
          <input type="text" class="class-name-input" value="${safeName}" aria-label="Nombre de clase" />
          <span class="sample-count-badge"></span>
          <button class="icon-btn btn-clear-samples" type="button" title="Vaciar fotos de esta clase" aria-label="Vaciar fotos de ${safeName}">${icon('eraser')}</button>
          <button class="icon-btn btn-delete-class" type="button" title="Eliminar clase" aria-label="Eliminar clase ${safeName}" ${classes.length <= 2 ? 'disabled' : ''}>${icon('trash')}</button>
        </div>
        <div class="thumb-strip"></div>
        <div class="class-actions">
          <button class="btn burst-btn" type="button" aria-label="Mantén presionado para capturar fotos de ${safeName} en ráfaga">${icon('camera')} Capturar</button>
          <button class="btn btn-single-cap" type="button" title="Capturar 1 foto" aria-label="Capturar 1 foto de ${safeName}">+1</button>
          <label class="btn upload-btn" title="Subir imágenes desde la galería o la PC">
            ${icon('upload')} Subir
            <input type="file" accept="image/*" multiple class="visually-hidden input-upload-class" aria-label="Subir fotos para ${safeName}" />
          </label>
        </div>
      `;

      const nameInput = card.querySelector('.class-name-input');
      nameInput.addEventListener('change', () => {
        store.renameClass(cls.id, nameInput.value);
        visionEngine.syncClassNames(store.state.classes);
      });

      card.querySelector('.btn-clear-samples').addEventListener('click', () => {
        store.clearClassSamples(cls.id);
        showToast(`Fotos de "${cls.name}" borradas.`, 'info');
      });

      card.querySelector('.btn-delete-class').addEventListener('click', () => {
        if (store.deleteClass(cls.id)) {
          showToast(`Clase "${cls.name}" eliminada.`, 'info');
        }
      });

      const burstBtn = card.querySelector('.burst-btn');
      const startBurst = (e) => {
        e.preventDefault();
        if (burstInterval) return;
        const ok = captureSingleSample(cls.id);
        if (!ok) return;
        activeBurstBtn = burstBtn;
        burstBtn.classList.add('capturing');
        burstInterval = setInterval(() => {
          if (!captureSingleSample(cls.id)) {
            stopBurstCapture();
          }
        }, 125);
      };
      burstBtn.addEventListener('pointerdown', startBurst);
      burstBtn.addEventListener('pointerleave', () => {
        if (activeBurstBtn === burstBtn) stopBurstCapture();
      });

      card.querySelector('.btn-single-cap').addEventListener('click', () => {
        captureSingleSample(cls.id);
      });

      const uploadInput = card.querySelector('.input-upload-class');
      uploadInput.addEventListener('change', async (e) => {
        await addUploadedImages(cls.id, Array.from(e.target.files || []));
        uploadInput.value = '';
      });

      classListContainer.appendChild(card);
      updateClassCardUI(cls);
    });

    updateTrainingReadiness();
  }

  function updateSteps(readyCount) {
    if (!trainSteps) return;
    const done = {
      classes: store.state.classes.length >= 2,
      capture: readyCount >= 2,
      train: Boolean(store.state.modelTrained),
    };
    const current = ['classes', 'capture', 'train'].find((k) => !done[k]) || null;
    trainSteps.querySelectorAll('[data-step]').forEach((li) => {
      const key = li.dataset.step;
      li.classList.toggle('done', done[key]);
      li.classList.toggle('current', key === current);
      if (key === current) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
  }

  function updateTrainingReadiness() {
    const total = store.getTotalSamples();
    metricSamples.textContent = String(total);

    const readyClasses = store.state.classes.filter((c) => c.samples.length >= MIN_SAMPLES_PER_CLASS);
    const canTrain = store.state.aiReady && !store.state.isTraining && readyClasses.length >= 2;
    btnTrainModel.disabled = !canTrain;
    updateSteps(readyClasses.length);

    if (!store.state.isTraining) {
      if (store.state.modelTrained) {
        modelReadyPill.className = 'pill ok';
        modelReadyText.textContent = `Entrenado (${store.state.trainedClassNames.length} clases)`;
      } else {
        modelReadyPill.className = 'pill warn';
        modelReadyText.textContent = 'Sin entrenar';
      }

      const reason = trainingBlockReason(store.state.classes, { aiReady: store.state.aiReady });
      trainStatusLabel.classList.toggle('warn', Boolean(reason) && store.state.aiReady);
      trainStatusLabel.textContent =
        reason || `Listo para entrenar ${readyClasses.length} clases con ${total} fotos.`;
    }
  }

  async function runTraining() {
    if (store.state.isTraining) return;
    const epochs = parseInt(inputEpochs.value, 10) || 20;
    const learningRate = parseFloat(inputLR.value) || 0.001;

    store.set({ isTraining: true }, 'training-start');
    btnTrainModel.disabled = true;
    btnQuickDemo.disabled = true;
    modelReadyPill.className = 'pill info';
    modelReadyText.textContent = 'Entrenando...';
    trainStatusLabel.textContent = 'Optimizando red neuronal profunda...';
    trainEpochLabel.textContent = `0 / ${epochs}`;
    trainProgressFill.style.width = '0%';

    try {
      const result = await visionEngine.train(store.state.classes, {
        epochs,
        learningRate,
        onEpochEnd: ({ epoch, totalEpochs, loss, acc, history }) => {
          const pct = Math.round((epoch / totalEpochs) * 100);
          trainProgressFill.style.width = `${pct}%`;
          trainEpochLabel.textContent = `${epoch} / ${totalEpochs}`;
          metricLoss.textContent = loss.toFixed(3);
          metricAcc.textContent = `${Math.round(acc * 100)}%`;
          drawTrainingChart(trainingChart, history);
        },
      });

      store.set(
        {
          isTraining: false,
          modelTrained: true,
          trainedClassIds: result.classMeta.map((c) => c.id),
          trainedClassNames: result.classMeta.map((c) => c.name),
          trainedClassColors: result.classMeta.map((c) => c.color),
          trainingHistory: result.history,
          lastMetrics: { loss: result.finalLoss, acc: result.finalAcc, epochs },
        },
        'model-changed'
      );

      trainStatusLabel.textContent = `Entrenamiento completado · Precisión ${Math.round(result.finalAcc * 100)}%`;
      playSuccessChime();
      showToast(`Modelo entrenado con ${Math.round(result.finalAcc * 100)}% de precisión. Auto-guardando...`, 'ok');

      // Auto-save to IndexedDB so user never loses model on page reload
      try {
        await visionEngine.saveToBrowser({
          lastMetrics: store.state.lastMetrics,
          classMappings: store.state.classMappings,
          programBlocks: store.state.programBlocks,
        });
        onModelSaved?.();
      } catch (saveErr) {
        console.warn('Auto-save warning:', saveErr);
      }
    } catch (err) {
      store.set({ isTraining: false }, 'training-error');
      trainStatusLabel.textContent = `Error: ${err.message}`;
      showToast(err.message, 'err');
    } finally {
      btnQuickDemo.disabled = false;
      updateTrainingReadiness();
    }
  }

  /**
   * One-click interactive Quick Demo:
   * Uses Virtual Camera cards to capture REAL MobileNet embeddings across 4 classes and trains the neural network!
   */
  async function runQuickDemo() {
    if (!store.state.aiReady) {
      showToast('Espera un momento a que MobileNet termine de cargar.', 'warn');
      return;
    }
    if (store.state.isTraining) return;

    btnQuickDemo.disabled = true;
    showToast('Generando muestras reales con Cámara Virtual y entrenando red neuronal...', 'info');

    const demoSpecs = [
      { id: 'cls_avanzar', name: 'Avanzar', color: CLASS_PALETTE[0], card: VIRTUAL_CARDS[0].id },
      { id: 'cls_girar_der', name: 'Girar Derecha', color: CLASS_PALETTE[1], card: VIRTUAL_CARDS[1].id },
      { id: 'cls_girar_izq', name: 'Girar Izquierda', color: CLASS_PALETTE[2], card: VIRTUAL_CARDS[2].id },
      { id: 'cls_neutro', name: 'Fondo / Neutro', color: CLASS_PALETTE[3], card: VIRTUAL_CARDS[4].id },
    ];

    store.state.classes = demoSpecs.map((d) => ({
      id: d.id,
      name: d.name,
      color: d.color,
      samples: [],
    }));
    store.state.classMappings = createDefaultMappings(store.state.classes);
    store.emit('classes-changed');

    cameraManager.startVirtualCamera(demoSpecs[0].card);

    for (const spec of demoSpecs) {
      cameraManager.setVirtualCard(spec.card);
      const cls = store.state.classes.find((c) => c.id === spec.id);
      for (let i = 0; i < 8; i++) {
        // Slightly advance virtual frame animation for diverse poses
        cameraManager._renderVirtualFrame(performance.now() + i * 320);
        const src = cameraManager.getFrameSource();
        const embedding = visionEngine.extractEmbedding(src);
        const thumb = cameraManager.captureThumbnail(src, 72);
        cls.samples.push({ embedding, thumb });
        await new Promise((r) => setTimeout(r, 25));
      }
      updateClassCardUI(cls);
      updateTrainingReadiness();
    }

    inputEpochs.value = '15';
    lblEpochs.textContent = '15';
    cameraManager.setVirtualCard(VIRTUAL_CARDS[0].id);
    await runTraining();
  }

  btnAddClass.addEventListener('click', () => {
    const cls = store.addClass();
    showToast(`Clase "${cls.name}" creada.`, 'info');
  });

  btnResetAllClasses.addEventListener('click', () => {
    visionEngine.disposeClassifier();
    store.resetAllClasses();
    metricLoss.textContent = '--';
    metricAcc.textContent = '--';
    trainProgressFill.style.width = '0%';
    trainEpochLabel.textContent = '0 / 0';
    drawTrainingChart(trainingChart, { loss: [], acc: [] });
    showToast('Clases y muestras reiniciadas.', 'info');
  });

  btnTrainModel.addEventListener('click', runTraining);
  btnQuickDemo.addEventListener('click', runQuickDemo);

  store.on('classes-changed', renderClasses);
  store.on('ai-ready', updateTrainingReadiness);
  store.on('model-changed', () => {
    updateTrainingReadiness();
    if (store.state.lastMetrics.loss !== null) {
      metricLoss.textContent = Number(store.state.lastMetrics.loss).toFixed(3);
      metricAcc.textContent = `${Math.round(Number(store.state.lastMetrics.acc) * 100)}%`;
      trainEpochLabel.textContent = `${store.state.lastMetrics.epochs} / ${store.state.lastMetrics.epochs}`;
      trainProgressFill.style.width = '100%';
    }
    drawTrainingChart(trainingChart, store.state.trainingHistory);
  });

  renderClasses();
  drawTrainingChart(trainingChart, store.state.trainingHistory);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
