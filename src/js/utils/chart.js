/**
 * Lightweight 2D Canvas chart for real-time Loss & Accuracy visualization.
 */

export function drawTrainingChart(canvas, history) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(260, Math.round(rect.width || canvas.width));
  const height = Math.max(140, Math.round(rect.height || canvas.height));

  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  // Background
  ctx.fillStyle = '#050914';
  ctx.fillRect(0, 0, width, height);

  const pad = { top: 24, right: 16, bottom: 24, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  // Grid lines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.font = '10px Inter, sans-serif';
  ctx.fillStyle = '#64748b';

  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    const label = `${Math.round((1 - i / 4) * 100)}%`;
    ctx.fillText(label, 4, y + 3);
  }

  // Legend
  ctx.font = '600 11px Inter, sans-serif';
  ctx.fillStyle = '#22c55e';
  ctx.fillText('● Precisión (0-100%)', pad.left, 14);
  ctx.fillStyle = '#f59e0b';
  ctx.fillText('● Pérdida (Loss)', pad.left + 135, 14);

  const acc = history?.acc || [];
  const loss = history?.loss || [];

  if (acc.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('La curva de aprendizaje aparecerá al entrenar', width / 2, height / 2 + 6);
    ctx.restore();
    return;
  }

  const maxLoss = Math.max(1.5, ...loss);
  const stepX = acc.length > 1 ? plotW / (acc.length - 1) : plotW;

  // Draw Accuracy curve (green)
  ctx.beginPath();
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 2.2;
  acc.forEach((val, idx) => {
    const x = pad.left + (acc.length === 1 ? plotW / 2 : idx * stepX);
    const y = pad.top + plotH * (1 - Math.max(0, Math.min(1, val)));
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Draw Loss curve (amber, normalized to maxLoss)
  ctx.beginPath();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 2;
  loss.forEach((val, idx) => {
    const x = pad.left + (loss.length === 1 ? plotW / 2 : idx * stepX);
    const norm = Math.max(0, Math.min(1, val / maxLoss));
    const y = pad.top + plotH * (1 - norm);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // X-axis labels
  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.fillText('Época 1', pad.left, height - 6);
  ctx.textAlign = 'right';
  ctx.fillText(`Época ${acc.length}`, width - pad.right, height - 6);

  ctx.restore();
}

/**
 * Gráfica de conteo de personas en el tiempo:
 * personas en escena (por cuadro) y personas distintas acumuladas.
 * @param {Array<{t:number,inScene:number,unique:number}>} timeline t en segundos
 */
export function drawCountChart(canvas, timeline = []) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(260, Math.round(rect.width || canvas.width));
  const height = Math.max(140, Math.round(rect.height || canvas.height));

  if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
    canvas.width = width * dpr;
    canvas.height = height * dpr;
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = '#050914';
  ctx.fillRect(0, 0, width, height);

  const pad = { top: 24, right: 16, bottom: 24, left: 36 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  ctx.font = '600 11px Inter, sans-serif';
  ctx.fillStyle = '#22c55e';
  ctx.fillText('● Distintas (acumulado)', pad.left, 14);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('● En escena', pad.left + 160, 14);

  if (timeline.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '12px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('El conteo en el tiempo aparecerá aquí', width / 2, height / 2 + 6);
    ctx.restore();
    return;
  }

  let maxY = 1;
  for (const p of timeline) {
    if (p.unique > maxY) maxY = p.unique;
    if (p.inScene > maxY) maxY = p.inScene;
  }
  maxY = Math.ceil(maxY * 1.1);
  const t0 = timeline[0].t;
  const t1 = timeline[timeline.length - 1].t;
  const span = Math.max(t1 - t0, 1e-6);

  // Cuadrícula y eje Y (enteros)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.font = '10px Inter, sans-serif';
  ctx.fillStyle = '#64748b';
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(String(Math.round(maxY * (1 - i / 4))), 6, y + 3);
  }

  // Submuestreo para no dibujar más puntos que píxeles
  const stride = Math.max(1, Math.floor(timeline.length / plotW));
  const xOf = (t) => pad.left + (timeline.length === 1 ? plotW / 2 : ((t - t0) / span) * plotW);
  const yOf = (v) => pad.top + plotH * (1 - v / maxY);

  const drawSeries = (key, color, stepped) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    let prevY = null;
    for (let i = 0; i < timeline.length; i += stride) {
      const p = timeline[i];
      const x = xOf(p.t);
      const y = yOf(p[key]);
      if (prevY === null) ctx.moveTo(x, y);
      else {
        if (stepped) ctx.lineTo(x, prevY);
        ctx.lineTo(x, y);
      }
      prevY = y;
    }
    const last = timeline[timeline.length - 1];
    ctx.lineTo(xOf(last.t), yOf(last[key]));
    ctx.stroke();
  };
  drawSeries('inScene', '#38bdf8', false);
  drawSeries('unique', '#22c55e', true);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.fillText(`${t0.toFixed(1)} s`, pad.left, height - 6);
  ctx.textAlign = 'right';
  ctx.fillText(`${t1.toFixed(1)} s`, width - pad.right, height - 6);
  ctx.restore();
}
