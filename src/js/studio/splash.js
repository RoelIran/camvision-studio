/**
 * Splash / preload screen with the UCV emblem.
 * Shows the real loading progress of the pedestrian detector (YOLO11n) and,
 * on failure, what failed plus "Reintentar" and "Continuar a Entrenar".
 */

const MIN_VISIBLE_MS = 700; // keep the brand visible briefly even when models come from cache

/** Maps a PersonDetector progress message to the splash step it belongs to. */
export function stepForMessage(message = '') {
  const m = String(message).toLowerCase();
  if (m.includes('onnx')) return 'runtime';
  if (m.includes('descargando')) return 'model';
  if (m.includes('preparando')) return 'prepare';
  if (m.includes('listo')) return 'ready';
  return null;
}

export function createSplash({ onRetry = null, onSkip = null } = {}) {
  const root = document.getElementById('splash');
  if (!root) {
    const noop = () => {};
    return { progress: noop, done: noop, fail: noop, setRetry: noop };
  }

  const bar = root.querySelector('[role="progressbar"]');
  const barFill = root.querySelector('.splash-bar-fill');
  const statusText = root.querySelector('.splash-status-text');
  const statusPct = root.querySelector('.splash-status-pct');
  const loader = root.querySelector('.splash-loader');
  const errorBox = root.querySelector('.splash-error');
  const errorDetail = root.querySelector('.splash-error-detail');
  const btnRetry = root.querySelector('[data-splash-retry]');
  const btnSkip = root.querySelector('[data-splash-skip]');
  const steps = Array.from(root.querySelectorAll('[data-splash-step]'));
  const shownAt = performance.now();
  const ORDER = ['runtime', 'model', 'prepare'];
  let retryHandler = onRetry;
  let closed = false;

  function setStep(current) {
    const idx = ORDER.indexOf(current);
    steps.forEach((li) => {
      const i = ORDER.indexOf(li.dataset.splashStep);
      li.classList.toggle('done', idx > i || current === 'ready');
      li.classList.toggle('current', i === idx);
    });
  }

  function setPct(pct) {
    if (!Number.isFinite(pct)) return;
    const value = Math.max(0, Math.min(100, Math.round(pct)));
    barFill.style.width = `${value}%`;
    bar.setAttribute('aria-valuenow', String(value));
    statusPct.textContent = `${value}%`;
  }

  function progress(message, pct) {
    if (closed) return;
    const step = stepForMessage(message);
    if (step) setStep(step);
    if (message) statusText.textContent = message;
    setPct(pct);
  }

  function done() {
    if (closed) return;
    closed = true;
    setStep('ready');
    setPct(100);
    statusText.textContent = 'Detector de peatones listo';
    const wait = Math.max(0, MIN_VISIBLE_MS - (performance.now() - shownAt));
    setTimeout(() => {
      root.classList.add('splash-leaving');
      root.setAttribute('aria-busy', 'false');
      setTimeout(() => {
        root.hidden = true;
      }, 260);
    }, wait);
  }

  function fail(err) {
    if (closed) return;
    root.setAttribute('aria-busy', 'false');
    loader.hidden = true;
    errorBox.hidden = false;
    const msg = err?.message || String(err || '');
    errorDetail.textContent = /fetch|network|conexi/i.test(msg)
      ? 'Se cortó la conexión mientras se descargaba el modelo YOLO11n (~11 MB). Revisa tu conexión y vuelve a intentarlo.'
      : `${msg || 'Error desconocido.'} Puedes reintentar o seguir en Entrenar.`;
    btnRetry.focus();
  }

  btnRetry?.addEventListener('click', () => {
    errorBox.hidden = true;
    loader.hidden = false;
    root.setAttribute('aria-busy', 'true');
    setPct(0);
    statusText.textContent = 'Reintentando…';
    retryHandler?.();
  });

  btnSkip?.addEventListener('click', () => {
    closed = true;
    root.hidden = true;
    onSkip?.();
  });

  return {
    progress,
    done,
    fail,
    setRetry(fn) {
      retryHandler = fn;
    },
  };
}
