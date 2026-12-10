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
