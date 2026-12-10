/**
 * ProgramView: "Programar con la Cámara" module.
 * - Maps trained vision classes to programming commands
 * - Live reactive execution & camera-to-blocks recording
 * - Visual block sequence builder with Repeat loops, Wait-for-Class, and Conditionals
 * - Interactive 2D Robot Grid Simulator + Real-time Execution Console
 */

import { store, nextId } from '../state/store.js';
import { cameraManager } from '../camera/cameraManager.js';
import { visionEngine } from '../ml/visionEngine.js';
import { playTone, playSuccessChime } from '../utils/audio.js';

const GRID_SIZE = 7;
const DIRS = [
  { name: 'Norte ↑', dx: 0, dy: -1, angle: -Math.PI / 2 },
  { name: 'Este →', dx: 1, dy: 0, angle: 0 },
  { name: 'Sur ↓', dx: 0, dy: 1, angle: Math.PI / 2 },
  { name: 'Oeste ←', dx: -1, dy: 0, angle: Math.PI },
];

const STATE_COLORS = {
  LISTO: '#38bdf8',
  ACTIVO: '#22c55e',
  ALERTA: '#ef4444',
  TURBO: '#f59e0b',
  PAUSA: '#a855f7',
};

const COMMAND_DEFS = {
  none: { label: 'Sin acción (Ignorar)', color: '#64748b', paramType: 'none' },
  forward: { label: '⬆️ Avanzar', color: '#38bdf8', paramType: 'number', defaultParam: '1', placeholder: 'pasos' },
  backward: { label: '⬇️ Retroceder', color: '#0ea5e9', paramType: 'number', defaultParam: '1', placeholder: 'pasos' },
  turn_left: { label: '↩️ Girar Izquierda', color: '#34d399', paramType: 'none' },
  turn_right: { label: '↪️ Girar Derecha', color: '#a855f7', paramType: 'none' },
  repeat_start: { label: '🔁 Repetir (veces)', color: '#ec4899', paramType: 'number', defaultParam: '3', placeholder: 'veces' },
  repeat_end: { label: '🔚 Fin Repetir', color: '#ec4899', paramType: 'none' },
  wait_class: { label: '👁️ Esperar Clase', color: '#f59e0b', paramType: 'class', defaultParam: '' },
  if_class: { label: '❓ Si Cámara =', color: '#fbbf24', paramType: 'class', defaultParam: '' },
  print: { label: '💬 Imprimir mensaje', color: '#22c55e', paramType: 'text', defaultParam: 'Hola desde CamVision!', placeholder: 'mensaje' },
  set_state: { label: '🚦 Cambiar estado', color: '#f97316', paramType: 'state', defaultParam: 'ACTIVO' },
  inc_counter: { label: '➕ Sumar contador', color: '#818cf8', paramType: 'number', defaultParam: '1', placeholder: 'valor' },
  beep: { label: '🔔 Emitir sonido (Hz)', color: '#14b8a6', paramType: 'number', defaultParam: '580', placeholder: 'Hz' },
  wait_ms: { label: '⏱️ Pausa (ms)', color: '#94a3b8', paramType: 'number', defaultParam: '450', placeholder: 'ms' },
};

const MAPPING_OPTIONS = [
  'none',
  'forward',
  'backward',
  'turn_right',
  'turn_left',
  'print',
  'set_state',
  'inc_counter',
  'beep',
];

export function initProgramView({ showToast, startInferenceLoop }) {
  // DOM elements
  const progSensorBadge = document.getElementById('progSensorBadge');
  const progConfBadge = document.getElementById('progConfBadge');
  const progDetectedName = document.getElementById('progDetectedName');
  const progMappedPreview = document.getElementById('progMappedPreview');
  const gestureHoldFill = document.getElementById('gestureHoldFill');
  const holdDelayLabel = document.getElementById('holdDelayLabel');
  const holdMsSlider = document.getElementById('holdMsSlider');
  const holdMsText = document.getElementById('holdMsText');

  const btnReactiveMode = document.getElementById('btnReactiveMode');
  const btnRecordWithCam = document.getElementById('btnRecordWithCam');
  const classMappingList = document.getElementById('classMappingList');

  const arenaCanvas = document.getElementById('robotArenaCanvas');
  const btnResetArena = document.getElementById('btnResetArena');
  const botPosVal = document.getElementById('botPosVal');
  const botDirVal = document.getElementById('botDirVal');
  const botStateVal = document.getElementById('botStateVal');
  const botCounterVal = document.getElementById('botCounterVal');

  const executionConsole = document.getElementById('executionConsole');
  const btnCopyConsole = document.getElementById('btnCopyConsole');
  const btnClearConsole = document.getElementById('btnClearConsole');

  const blockPalette = document.getElementById('blockPalette');
  const programBlocksContainer = document.getElementById('programBlocksContainer');
  const presetProgramSelect = document.getElementById('presetProgramSelect');
  const btnClearProgram = document.getElementById('btnClearProgram');

  const btnRunProgram = document.getElementById('btnRunProgram');
  const btnStepProgram = document.getElementById('btnStepProgram');
  const btnLoopProgram = document.getElementById('btnLoopProgram');
  const btnStopProgram = document.getElementById('btnStopProgram');

  // Robot Simulator State
  const bot = {
    x: 3,
    y: 3,
    dir: 0,
    state: 'LISTO',
    counter: 0,
    trail: [{ x: 3, y: 3 }],
    stars: [
      { x: 3, y: 1, collected: false },
      { x: 5, y: 3, collected: false },
      { x: 1, y: 5, collected: false },
    ],
    speech: '',
    speechUntil: 0,
  };

  // Gesture hold debounce tracker
  const holdTracker = {
    classId: null,
    startedAt: 0,
    lastFiredAt: 0,
  };

  // Program Interpreter State
  const runner = {
    running: false,
    loopMode: false,
    abortToken: 0,
    pc: 0,
    loopStack: [],
    waitResolver: null,
    waitTargetClassId: null,
  };

  // --- Console Logger ---
  function logConsole(tag, message) {
    const now = new Date();
    const ts = now.toTimeString().slice(0, 8);
    const line = document.createElement('div');
    line.className = 'console-line';
    line.innerHTML = `<span class="console-time">${ts}</span><span class="console-tag ${tag}">[${tag}]</span><span>${escapeHtml(message)}</span>`;
    executionConsole.appendChild(line);
    // Keep last 120 lines
    while (executionConsole.children.length > 120) {
      executionConsole.removeChild(executionConsole.firstChild);
    }
    executionConsole.scrollTop = executionConsole.scrollHeight;
  }

  btnClearConsole.addEventListener('click', () => {
    executionConsole.innerHTML = '';
    logConsole('INFO', 'Consola limpiada.');
  });

  btnCopyConsole.addEventListener('click', async () => {
    const text = Array.from(executionConsole.children)
      .map((el) => el.textContent)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Registro de consola copiado.', 'ok');
    } catch {
      showToast('No se pudo copiar al portapapeles.', 'warn');
    }
  });

  // --- Robot Arena Rendering & Actions ---
  function resetBot() {
    bot.x = 3;
    bot.y = 3;
    bot.dir = 0;
    bot.state = 'LISTO';
    bot.counter = 0;
    bot.trail = [{ x: 3, y: 3 }];
    bot.stars = [
      { x: 3, y: 1, collected: false },
      { x: 5, y: 3, collected: false },
      { x: 1, y: 5, collected: false },
    ];
    bot.speech = '';
    bot.speechUntil = 0;
    runner.pc = 0;
    runner.loopStack = [];
    updateBotHud();
    drawArena();
    logConsole('INFO', 'Escenario reiniciado en (3, 3) mirando al Norte.');
  }

  function updateBotHud() {
    botPosVal.textContent = `(${bot.x}, ${bot.y})`;
    botDirVal.textContent = DIRS[bot.dir].name;
    botStateVal.textContent = bot.state;
    botStateVal.style.color = STATE_COLORS[bot.state] || '#38bdf8';
    botCounterVal.textContent = String(bot.counter);
  }

  function drawArena() {
    if (!arenaCanvas) return;
    const ctx = arenaCanvas.getContext('2d');
    const size = arenaCanvas.width;
    const pad = 20;
    const cell = (size - pad * 2) / GRID_SIZE;

    // Background
    ctx.fillStyle = '#040916';
    ctx.fillRect(0, 0, size, size);

    // Grid cells
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const x = pad + c * cell;
        const y = pad + r * cell;
        ctx.fillStyle = (r + c) % 2 === 0 ? 'rgba(15, 23, 42, 0.9)' : 'rgba(22, 32, 54, 0.72)';
        ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      }
    }

    // Coordinates
    ctx.fillStyle = '#475569';
    ctx.font = '10px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    for (let i = 0; i < GRID_SIZE; i++) {
      ctx.fillText(String(i), pad + i * cell + cell / 2, 13);
      ctx.fillText(String(i), 10, pad + i * cell + cell / 2 + 3);
    }

    // Movement Trail
    if (bot.trail.length > 1) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      bot.trail.forEach((pt, idx) => {
        const cx = pad + pt.x * cell + cell / 2;
        const cy = pad + pt.y * cell + cell / 2;
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
    }

    // Collectible Stars
    bot.stars.forEach((star) => {
      if (star.collected) return;
      const cx = pad + star.x * cell + cell / 2;
      const cy = pad + star.y * cell + cell / 2;
      ctx.save();
      ctx.fillStyle = '#fbbf24';
      ctx.shadowColor = 'rgba(251, 191, 36, 0.6)';
      ctx.shadowBlur = 10;
      ctx.font = '20px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('★', cx, cy + 1);
      ctx.restore();
    });

    // Robot Avatar
    const bx = pad + bot.x * cell + cell / 2;
    const by = pad + bot.y * cell + cell / 2;
    const aura = STATE_COLORS[bot.state] || '#38bdf8';

    ctx.save();
    ctx.translate(bx, by);

    // Aura Glow
    ctx.beginPath();
    ctx.arc(0, 0, cell * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = `${aura}33`;
    ctx.fill();
    ctx.strokeStyle = aura;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Directional Pointer
    ctx.rotate(DIRS[bot.dir].angle);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(cell * 0.3, 0);
    ctx.lineTo(-cell * 0.2, -cell * 0.2);
    ctx.lineTo(-cell * 0.1, 0);
    ctx.lineTo(-cell * 0.2, cell * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Speech Bubble (from print command)
    if (bot.speech && Date.now() < bot.speechUntil) {
      ctx.save();
      ctx.font = '600 12px Inter, sans-serif';
      const text = bot.speech.slice(0, 32);
      const tw = ctx.measureText(text).width + 18;
      const rx = Math.max(8, Math.min(size - tw - 8, bx - tw / 2));
      const ry = Math.max(8, by - cell * 0.9);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.92)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(rx, ry, tw, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, rx + 9, ry + 12);
      ctx.restore();
    }
  }

  function executeSingleCommand(type, param, source = 'CMD') {
    const num = Math.max(1, Math.min(20, parseInt(param, 10) || 1));

    switch (type) {
      case 'none':
        return;
      case 'forward':
      case 'backward': {
        const sign = type === 'forward' ? 1 : -1;
        const d = DIRS[bot.dir];
        let moved = 0;
        for (let i = 0; i < num; i++) {
          const nx = bot.x + d.dx * sign;
          const ny = bot.y + d.dy * sign;
          if (nx >= 0 && nx < GRID_SIZE && ny >= 0 && ny < GRID_SIZE) {
            bot.x = nx;
            bot.y = ny;
            bot.trail.push({ x: bot.x, y: bot.y });
            if (bot.trail.length > 45) bot.trail.shift();
            moved += 1;
            // Check star collection
            bot.stars.forEach((star) => {
              if (!star.collected && star.x === bot.x && star.y === bot.y) {
                star.collected = true;
                bot.counter += 10;
                playSuccessChime();
                logConsole('STATE', `★ ¡Objetivo recolectado en (${bot.x}, ${bot.y})! +10 contador.`);
              }
            });
          } else {
            logConsole('WARN', `Límite del escenario alcanzado en (${bot.x}, ${bot.y}).`);
            playTone(210, 120, 'sawtooth', 0.1);
            break;
          }
        }
        if (moved > 0) {
          playTone(type === 'forward' ? 520 : 420, 75, 'triangle', 0.1);
          logConsole(source, `${type === 'forward' ? 'Avanzar' : 'Retroceder'} ${moved} paso(s) → (${bot.x}, ${bot.y})`);
        }
        break;
      }
      case 'turn_right':
        bot.dir = (bot.dir + 1) % 4;
        playTone(620, 70, 'sine', 0.09);
        logConsole(source, `Girar Derecha → mirando ${DIRS[bot.dir].name}`);
        break;
      case 'turn_left':
        bot.dir = (bot.dir + 3) % 4;
        playTone(460, 70, 'sine', 0.09);
        logConsole(source, `Girar Izquierda → mirando ${DIRS[bot.dir].name}`);
        break;
      case 'print': {
        const msg = String(param || '¡Hola CamVision!');
        bot.speech = msg;
        bot.speechUntil = Date.now() + 3200;
        logConsole(source, `Imprimir: "${msg}"`);
        setTimeout(() => drawArena(), 3300);
        break;
      }
      case 'set_state': {
        const st = String(param || 'ACTIVO').toUpperCase();
        bot.state = st;
        playTone(st === 'ALERTA' ? 280 : 720, 130, 'triangle', 0.12);
        logConsole('STATE', `Estado cambiado a: ${st}`);
        break;
      }
      case 'inc_counter': {
        const delta = parseInt(param, 10) || 1;
        bot.counter += delta;
        logConsole(source, `Contador ${delta >= 0 ? '+' : ''}${delta} → ${bot.counter}`);
        break;
      }
      case 'beep': {
        const freq = Math.max(150, Math.min(2000, parseInt(param, 10) || 580));
        playTone(freq, 160, 'sine', 0.14);
        logConsole(source, `Sonido emitido (${freq} Hz)`);
        break;
      }
      default:
        break;
    }

    updateBotHud();
    drawArena();
  }

  // --- Class-to-Command Mapping UI ---
  function renderMappings() {
    classMappingList.innerHTML = '';
    const classes = store.state.classes;

    classes.forEach((cls) => {
      if (!store.state.classMappings[cls.id]) {
        store.state.classMappings[cls.id] = { command: 'none', param: '' };
      }
      const mapping = store.state.classMappings[cls.id];
      const def = COMMAND_DEFS[mapping.command] || COMMAND_DEFS.none;

      const row = document.createElement('div');
      row.className = 'mapping-item';
      row.style.setProperty('--class-color', cls.color);

      const optionsHtml = MAPPING_OPTIONS.map(
        (cmdKey) =>
          `<option value="${cmdKey}" ${mapping.command === cmdKey ? 'selected' : ''}>${COMMAND_DEFS[cmdKey].label}</option>`
      ).join('');

      let paramHtml = '<span style="font-size:0.78rem; color:var(--text-muted);">Sin parámetro</span>';
      if (def.paramType === 'state') {
        paramHtml = `
          <select class="select map-param" aria-label="Estado">
            ${Object.keys(STATE_COLORS)
              .map((st) => `<option value="${st}" ${mapping.param === st ? 'selected' : ''}>${st}</option>`)
              .join('')}
          </select>
        `;
      } else if (def.paramType === 'number' || def.paramType === 'text') {
        paramHtml = `<input type="${def.paramType === 'number' ? 'number' : 'text'}" class="input map-param" value="${escapeHtml(mapping.param ?? def.defaultParam ?? '')}" placeholder="${def.placeholder || ''}" />`;
      }

      row.innerHTML = `
        <div style="font-weight:700; font-size:0.88rem; display:flex; align-items:center; gap:7px;">
          <span style="width:10px; height:10px; border-radius:50%; background:${cls.color}; flex-shrink:0;"></span>
          <span>${escapeHtml(cls.name)}</span>
        </div>
        <select class="select map-cmd" aria-label="Comando para ${escapeHtml(cls.name)}">${optionsHtml}</select>
        <div class="map-param-slot">${paramHtml}</div>
      `;

      row.querySelector('.map-cmd').addEventListener('change', (e) => {
        const nextCmd = e.target.value;
        const nextDef = COMMAND_DEFS[nextCmd] || COMMAND_DEFS.none;
        store.state.classMappings[cls.id] = {
          command: nextCmd,
          param: nextDef.defaultParam ?? '',
        };
        renderMappings();
      });

      const paramInput = row.querySelector('.map-param');
      if (paramInput) {
        paramInput.addEventListener('input', (e) => {
          store.state.classMappings[cls.id].param = e.target.value;
        });
        paramInput.addEventListener('change', (e) => {
          store.state.classMappings[cls.id].param = e.target.value;
        });
      }

      classMappingList.appendChild(row);
    });
  }

  // --- Visual Block Sequence UI ---
  function renderProgramBlocks() {
    const blocks = store.state.programBlocks;
    programBlocksContainer.innerHTML = '';

    if (!blocks.length) {
      programBlocksContainer.innerHTML = `
        <div style="text-align:center; padding:26px 12px; color:var(--text-muted); font-size:0.86rem; border:1px dashed var(--border-subtle); border-radius:10px;">
          Tu programa está vacío. Agrega bloques arriba o activa <strong>"⏺️ Grabar Bloques con Cámara"</strong> para programar mostrando gestos.
        </div>
      `;
      return;
    }

    let indentLevel = 0;

    blocks.forEach((blk, idx) => {
      const def = COMMAND_DEFS[blk.type] || COMMAND_DEFS.print;
      if (blk.type === 'repeat_end' && indentLevel > 0) {
        indentLevel -= 1;
      }

      const el = document.createElement('div');
      el.className = 'code-block';
      if (indentLevel > 0) el.classList.add('indented');
      if (store.state.activeBlockIndex === idx) {
        el.classList.add(runner.waitTargetClassId ? 'waiting' : 'running');
      }
      el.style.setProperty('--block-color', def.color);

      let paramControl = '';
      if (def.paramType === 'number') {
        paramControl = `<input type="number" class="block-param" value="${escapeHtml(blk.param ?? def.defaultParam)}" min="1" max="5000" aria-label="Valor" />`;
      } else if (def.paramType === 'text') {
        paramControl = `<input type="text" class="block-param" value="${escapeHtml(blk.param ?? def.defaultParam)}" placeholder="${def.placeholder || ''}" aria-label="Texto" />`;
      } else if (def.paramType === 'state') {
        paramControl = `
          <select class="block-param" aria-label="Estado">
            ${Object.keys(STATE_COLORS)
              .map((st) => `<option value="${st}" ${blk.param === st ? 'selected' : ''}>${st}</option>`)
              .join('')}
          </select>
        `;
      } else if (def.paramType === 'class') {
        const classes = store.state.classes;
        const selected = blk.param || classes[0]?.id || '';
        if (!blk.param && selected) blk.param = selected;
        paramControl = `
          <select class="block-param" aria-label="Clase de cámara">
            ${classes
              .map((c) => `<option value="${c.id}" ${selected === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`)
              .join('')}
          </select>
        `;
      }

      el.innerHTML = `
        <div class="block-main">
          <span class="block-index">${String(idx + 1).padStart(2, '0')}</span>
          <span class="block-label">${def.label}</span>
          ${paramControl}
        </div>
        <div class="block-actions">
          <button class="icon-btn btn-up" type="button" title="Subir" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button class="icon-btn btn-down" type="button" title="Bajar" ${idx === blocks.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="icon-btn btn-dup" type="button" title="Duplicar">⧉</button>
          <button class="icon-btn btn-del" type="button" title="Eliminar">✕</button>
        </div>
      `;

      const paramEl = el.querySelector('.block-param');
      if (paramEl) {
        paramEl.addEventListener('input', (e) => {
          blk.param = e.target.value;
        });
        paramEl.addEventListener('change', (e) => {
          blk.param = e.target.value;
        });
      }

      el.querySelector('.btn-up').addEventListener('click', () => {
        if (idx === 0) return;
        [blocks[idx - 1], blocks[idx]] = [blocks[idx], blocks[idx - 1]];
        renderProgramBlocks();
      });
      el.querySelector('.btn-down').addEventListener('click', () => {
        if (idx >= blocks.length - 1) return;
        [blocks[idx + 1], blocks[idx]] = [blocks[idx], blocks[idx + 1]];
        renderProgramBlocks();
      });
      el.querySelector('.btn-dup').addEventListener('click', () => {
        blocks.splice(idx + 1, 0, { ...blk, id: nextId('blk') });
        renderProgramBlocks();
      });
      el.querySelector('.btn-del').addEventListener('click', () => {
        blocks.splice(idx, 1);
        renderProgramBlocks();
      });

      programBlocksContainer.appendChild(el);

      if (blk.type === 'repeat_start') {
        indentLevel += 1;
      }
    });
  }

  function addBlock(type, customParam = null) {
    const def = COMMAND_DEFS[type];
    if (!def) return;
    let param = customParam !== null ? customParam : def.defaultParam ?? '';
    if (def.paramType === 'class' && !param) {
      param = store.state.classes[0]?.id || '';
    }
    store.state.programBlocks.push({
      id: nextId('blk'),
      type,
      param,
    });
    renderProgramBlocks();
    programBlocksContainer.scrollTop = programBlocksContainer.scrollHeight;
  }

  blockPalette.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add-block]');
    if (!btn) return;
    addBlock(btn.dataset.addBlock);
  });

  btnClearProgram.addEventListener('click', () => {
    stopProgram();
    store.state.programBlocks = [];
    renderProgramBlocks();
    logConsole('INFO', 'Secuencia de bloques vaciada.');
  });

  presetProgramSelect.addEventListener('change', () => {
    const key = presetProgramSelect.value;
    if (!key) return;
    stopProgram();
    const firstCls = store.state.classes[0]?.id || '';
    const secondCls = store.state.classes[1]?.id || firstCls;

    if (key === 'square') {
      store.state.programBlocks = [
        { id: nextId('blk'), type: 'set_state', param: 'ACTIVO' },
        { id: nextId('blk'), type: 'print', param: 'Patrulla cuadrada' },
        { id: nextId('blk'), type: 'repeat_start', param: '4' },
        { id: nextId('blk'), type: 'forward', param: '2' },
        { id: nextId('blk'), type: 'turn_right', param: '' },
        { id: nextId('blk'), type: 'inc_counter', param: '1' },
        { id: nextId('blk'), type: 'repeat_end', param: '' },
        { id: nextId('blk'), type: 'beep', param: '720' },
      ];
    } else if (key === 'camera_wait') {
      store.state.programBlocks = [
        { id: nextId('blk'), type: 'set_state', param: 'PAUSA' },
        { id: nextId('blk'), type: 'print', param: 'Esperando señal visual...' },
        { id: nextId('blk'), type: 'wait_class', param: firstCls },
        { id: nextId('blk'), type: 'set_state', param: 'TURBO' },
        { id: nextId('blk'), type: 'forward', param: '2' },
        { id: nextId('blk'), type: 'beep', param: '680' },
        { id: nextId('blk'), type: 'print', param: '¡Señal recibida!' },
      ];
    } else if (key === 'interactive_loop') {
      store.state.programBlocks = [
        { id: nextId('blk'), type: 'if_class', param: firstCls },
        { id: nextId('blk'), type: 'forward', param: '1' },
        { id: nextId('blk'), type: 'if_class', param: secondCls },
        { id: nextId('blk'), type: 'turn_right', param: '' },
        { id: nextId('blk'), type: 'wait_ms', param: '500' },
      ];
    }
    renderProgramBlocks();
    logConsole('INFO', `Programa de ejemplo "${presetProgramSelect.options[presetProgramSelect.selectedIndex].text}" cargado.`);
    presetProgramSelect.value = '';
  });

  // --- Program Execution Engine ---
  function updateRunnerButtons() {
    btnRunProgram.disabled = runner.running;
    btnLoopProgram.disabled = runner.running;
    btnStepProgram.disabled = runner.running;
    btnStopProgram.disabled = !runner.running;
  }

  function sleepAbortable(ms, token) {
    return new Promise((resolve) => {
      const id = setTimeout(() => resolve(token === runner.abortToken), ms);
      if (token !== runner.abortToken) {
        clearTimeout(id);
        resolve(false);
      }
    });
  }

  function waitForCameraClass(classId, token) {
    const clsName = store.state.classes.find((c) => c.id === classId)?.name || classId;
    logConsole('CAM', `Esperando detectar clase "${clsName}" en la cámara...`);

    if (visionEngine.hasTrainedModel() && cameraManager.isActive() && !store.state.inferenceRunning) {
      startInferenceLoop();
    }

    return new Promise((resolve) => {
      runner.waitTargetClassId = classId;
      runner.waitResolver = (matched) => {
        runner.waitTargetClassId = null;
        runner.waitResolver = null;
        resolve(matched && token === runner.abortToken);
      };
      renderProgramBlocks();
    });
  }

  async function executeBlockAt(pc, token) {
    const blocks = store.state.programBlocks;
    const blk = blocks[pc];
    if (!blk) return blocks.length;

    store.set({ activeBlockIndex: pc }, 'active-block');
    renderProgramBlocks();

    switch (blk.type) {
      case 'repeat_start': {
        const times = Math.max(1, Math.min(50, parseInt(blk.param, 10) || 2));
        runner.loopStack.push({ startPc: pc, remaining: times });
        logConsole('LOOP', `Iniciando repetición (${times} veces)`);
        return pc + 1;
      }
      case 'repeat_end': {
        const top = runner.loopStack[runner.loopStack.length - 1];
        if (top) {
          top.remaining -= 1;
          if (top.remaining > 0) {
            logConsole('LOOP', `Siguiente iteración (restan ${top.remaining})`);
            return top.startPc + 1;
          }
          runner.loopStack.pop();
          logConsole('LOOP', 'Fin de bucle Repetir.');
        }
        return pc + 1;
      }
      case 'wait_ms': {
        const ms = Math.max(50, Math.min(5000, parseInt(blk.param, 10) || 400));
        logConsole('INFO', `Pausa de ${ms} ms`);
        await sleepAbortable(ms, token);
        return pc + 1;
      }
      case 'wait_class': {
        const ok = await waitForCameraClass(blk.param, token);
        if (!ok) return blocks.length;
        const clsName = store.state.classes.find((c) => c.id === blk.param)?.name || blk.param;
        logConsole('CAM', `¡Clase "${clsName}" detectada! Continuando programa.`);
        return pc + 1;
      }
      case 'if_class': {
        const pred = store.state.lastPrediction;
        const matched =
          pred &&
          pred.classId === blk.param &&
          pred.confidence >= store.state.confidenceThreshold;
        const clsName = store.state.classes.find((c) => c.id === blk.param)?.name || blk.param;
        if (matched) {
          logConsole('CAM', `Condición cumplida (Cámara = "${clsName}") → ejecutando siguiente bloque.`);
          return pc + 1;
        }
        logConsole('INFO', `Condición no cumplida (se esperaba "${clsName}") → omitiendo siguiente bloque.`);
        return pc + 2;
      }
      default: {
        executeSingleCommand(blk.type, blk.param, 'CMD');
        return pc + 1;
      }
    }
  }

  async function startProgram({ loop = false } = {}) {
    if (!store.state.programBlocks.length) {
      showToast('Agrega al menos un bloque antes de ejecutar.', 'warn');
      return;
    }
    stopProgram(false);

    runner.running = true;
    runner.loopMode = loop;
    runner.abortToken += 1;
    const token = runner.abortToken;
    runner.pc = 0;
    runner.loopStack = [];
    updateRunnerButtons();

    // Auto-start live inference if model is trained & camera is active
    if (visionEngine.hasTrainedModel() && cameraManager.isActive() && !store.state.inferenceRunning) {
      startInferenceLoop();
    }

    logConsole('INFO', loop ? 'Ejecutando programa en MODO BUCLE...' : 'Ejecutando secuencia de programa...');

    try {
      do {
        runner.pc = 0;
        runner.loopStack = [];
        while (runner.running && token === runner.abortToken && runner.pc < store.state.programBlocks.length) {
          runner.pc = await executeBlockAt(runner.pc, token);
          if (!runner.running || token !== runner.abortToken) break;
          await sleepAbortable(340, token);
        }
      } while (runner.loopMode && runner.running && token === runner.abortToken);
    } finally {
      if (token === runner.abortToken) {
        runner.running = false;
        runner.loopMode = false;
        store.set({ activeBlockIndex: -1 }, 'active-block');
        updateRunnerButtons();
        renderProgramBlocks();
        logConsole('INFO', 'Ejecución finalizada.');
      }
    }
  }

  async function stepProgram() {
    if (runner.running) return;
    if (!store.state.programBlocks.length) {
      showToast('No hay bloques para ejecutar paso a paso.', 'warn');
      return;
    }
    if (runner.pc >= store.state.programBlocks.length) {
      runner.pc = 0;
      runner.loopStack = [];
    }
    const token = runner.abortToken;
    runner.pc = await executeBlockAt(runner.pc, token);
    if (runner.pc >= store.state.programBlocks.length) {
      logConsole('INFO', 'Fin del programa alcanzado (el siguiente paso reiniciará desde el bloque 01).');
    }
  }

  function stopProgram(logStop = true) {
    runner.abortToken += 1;
    runner.running = false;
    runner.loopMode = false;
    if (runner.waitResolver) {
      runner.waitResolver(false);
    }
    store.set({ activeBlockIndex: -1 }, 'active-block');
    updateRunnerButtons();
    renderProgramBlocks();
    if (logStop) logConsole('WARN', 'Ejecución detenida por el usuario.');
  }

  btnRunProgram.addEventListener('click', () => startProgram({ loop: false }));
  btnLoopProgram.addEventListener('click', () => startProgram({ loop: true }));
  btnStepProgram.addEventListener('click', stepProgram);
  btnStopProgram.addEventListener('click', () => stopProgram(true));
  btnResetArena.addEventListener('click', resetBot);

  // --- Camera Reactive Mode & Camera-to-Blocks Recording ---
  holdMsSlider.addEventListener('input', () => {
    const ms = parseInt(holdMsSlider.value, 10);
    holdMsText.textContent = `${ms}ms`;
    holdDelayLabel.textContent = `${ms} ms`;
    store.set({ holdMs: ms }, 'hold-changed');
  });

  function ensureCameraAndModelForSensor() {
    if (!visionEngine.hasTrainedModel()) {
      showToast('Primero entrena o carga un modelo para usar la cámara como entrada.', 'warn');
      return false;
    }
    if (!cameraManager.isActive()) {
      showToast('Activa la cámara o Cámara Virtual arriba.', 'warn');
      return false;
    }
    if (!store.state.inferenceRunning) {
      startInferenceLoop();
    }
    return true;
  }

  btnReactiveMode.addEventListener('click', () => {
    const next = !store.state.reactiveMode;
    if (next && !ensureCameraAndModelForSensor()) return;
    store.set({ reactiveMode: next, recordWithCam: next ? false : store.state.recordWithCam }, 'reactive-mode');
    updateSensorButtons();
    logConsole('CAM', next ? 'Control en Vivo con Cámara ACTIVADO.' : 'Control en Vivo DESACTIVADO.');
  });

  btnRecordWithCam.addEventListener('click', () => {
    const next = !store.state.recordWithCam;
    if (next && !ensureCameraAndModelForSensor()) return;
    store.set({ recordWithCam: next, reactiveMode: next ? false : store.state.reactiveMode }, 'record-mode');
    updateSensorButtons();
    logConsole(
      'CAM',
      next
        ? 'Modo GRABAR BLOQUES CON CÁMARA activado: muestra gestos para construir tu programa.'
        : 'Grabación de bloques detenida.'
    );
  });

  function updateSensorButtons() {
    if (store.state.reactiveMode) {
      btnReactiveMode.textContent = '⏹ Detener Control en Vivo';
      btnReactiveMode.className = 'btn btn-danger btn-sm';
      progSensorBadge.textContent = 'Control en vivo activo';
    } else {
      btnReactiveMode.textContent = '⚡ Activar Control en Vivo';
      btnReactiveMode.className = 'btn btn-primary btn-sm';
    }

    if (store.state.recordWithCam) {
      btnRecordWithCam.textContent = '⏹ Detener Grabación';
      btnRecordWithCam.className = 'btn btn-warning btn-sm';
      progSensorBadge.textContent = 'Grabando bloques...';
    } else {
      btnRecordWithCam.textContent = '⏺️ Grabar Bloques con Cámara';
      btnRecordWithCam.className = 'btn btn-sm';
    }

    if (!store.state.reactiveMode && !store.state.recordWithCam) {
      progSensorBadge.textContent = store.state.inferenceRunning ? 'Sensor leyendo' : 'Sensor en espera';
    }
  }

  // Handle live predictions arriving from VisionEngine
  store.on('prediction', (pred) => {
    if (!pred) return;
    const pct = Math.round(pred.confidence * 100);
    const passes = pred.confidence >= store.state.confidenceThreshold;
    const mapping = store.state.classMappings[pred.classId] || { command: 'none', param: '' };
    const cmdDef = COMMAND_DEFS[mapping.command] || COMMAND_DEFS.none;

    progConfBadge.textContent = `${pct}%`;
    if (passes) {
      progDetectedName.textContent = pred.className;
      progDetectedName.style.color = pred.color;
      progMappedPreview.textContent = cmdDef.label;
    } else {
      progDetectedName.textContent = 'Baja confianza';
      progDetectedName.style.color = '#94a3b8';
      progMappedPreview.textContent = '—';
    }

    // Resolve Wait-For-Class block if waiting
    if (passes && runner.waitTargetClassId && pred.classId === runner.waitTargetClassId && runner.waitResolver) {
      runner.waitResolver(true);
      return;
    }

    // Debounced gesture hold for Reactive Mode or Record-with-Camera Mode
    if (!store.state.reactiveMode && !store.state.recordWithCam) {
      gestureHoldFill.style.width = '0%';
      holdTracker.classId = null;
      return;
    }

    if (!passes || mapping.command === 'none') {
      gestureHoldFill.style.width = '0%';
      holdTracker.classId = null;
      return;
    }

    const now = Date.now();
    if (holdTracker.classId !== pred.classId) {
      holdTracker.classId = pred.classId;
      holdTracker.startedAt = now;
    }

    const elapsed = now - holdTracker.startedAt;
    const holdMs = store.state.holdMs;
    const progress = Math.min(100, Math.round((elapsed / holdMs) * 100));
    gestureHoldFill.style.width = `${progress}%`;

    if (elapsed >= holdMs && now - holdTracker.lastFiredAt >= holdMs) {
      holdTracker.lastFiredAt = now;
      holdTracker.startedAt = now; // Require another holdMs for continuous repeat
      gestureHoldFill.style.width = '0%';

      if (store.state.reactiveMode) {
        logConsole('CAM', `Gesto confirmado: "${pred.className}" (${pct}%)`);
        executeSingleCommand(mapping.command, mapping.param, 'CMD');
      } else if (store.state.recordWithCam) {
        addBlock(mapping.command, mapping.param);
        playTone(840, 90, 'triangle', 0.12);
        logConsole('CAM', `Bloque grabado desde cámara: ${cmdDef.label} (por "${pred.className}")`);
        showToast(`Bloque agregado: ${cmdDef.label}`, 'ok');
      }
    }
  });

  store.on('classes-changed', () => {
    renderMappings();
    renderProgramBlocks();
  });

  store.on('model-changed', () => {
    renderMappings();
    renderProgramBlocks();
    updateSensorButtons();
  });

  store.on('inference-state', updateSensorButtons);

  // Initial render
  renderMappings();
  renderProgramBlocks();
  updateBotHud();
  drawArena();
  updateRunnerButtons();
  updateSensorButtons();
  logConsole('INFO', 'Módulo "Programar con la Cámara" listo. Entrena un modelo o prueba un ejemplo.');
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
