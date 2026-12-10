/**
 * Centralized reactive store for CamVision Studio.
 */

export const CLASS_PALETTE = [
  '#38bdf8', // Sky
  '#a855f7', // Purple
  '#22c55e', // Green
  '#f59e0b', // Amber
  '#f43f5e', // Rose
  '#14b8a6', // Teal
  '#6366f1', // Indigo
  '#ec4899', // Pink
];

export const DEFAULT_COMMANDS = [
  { command: 'forward', param: '1' },
  { command: 'turn_right', param: '' },
  { command: 'turn_left', param: '' },
  { command: 'set_state', param: 'ALERTA' },
  { command: 'print', param: '¡Señal detectada!' },
  { command: 'none', param: '' },
];

let uidCounter = 1;
export function nextId(prefix = 'id') {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}`;
}

export function createDefaultClasses() {
  return [
    {
      id: 'cls_avanzar',
      name: 'Avanzar',
      color: CLASS_PALETTE[0],
      samples: [], // { embedding: Float32Array, thumb: string }
    },
    {
      id: 'cls_girar',
      name: 'Girar Derecha',
      color: CLASS_PALETTE[1],
      samples: [],
    },
    {
      id: 'cls_neutro',
      name: 'Fondo / Neutro',
      color: CLASS_PALETTE[2],
      samples: [],
    },
  ];
}

export function createDefaultMappings(classes) {
  const map = {};
  classes.forEach((cls, idx) => {
    const lower = cls.name.toLowerCase();
    if (lower.includes('fondo') || lower.includes('neutro') || lower.includes('nada')) {
      map[cls.id] = { command: 'none', param: '' };
    } else if (lower.includes('avanz') || lower.includes('arriba')) {
      map[cls.id] = { command: 'forward', param: '1' };
    } else if (lower.includes('izq')) {
      map[cls.id] = { command: 'turn_left', param: '' };
    } else if (lower.includes('der') || lower.includes('girar')) {
      map[cls.id] = { command: 'turn_right', param: '' };
    } else if (lower.includes('stop') || lower.includes('alto') || lower.includes('alerta')) {
      map[cls.id] = { command: 'set_state', param: 'ALERTA' };
    } else {
      const def = DEFAULT_COMMANDS[idx % DEFAULT_COMMANDS.length];
      map[cls.id] = { ...def };
    }
  });
  return map;
}

export function createDefaultProgram() {
  return [
    { id: nextId('blk'), type: 'set_state', param: 'ACTIVO' },
    { id: nextId('blk'), type: 'print', param: 'Iniciando patrulla' },
    { id: nextId('blk'), type: 'repeat_start', param: '4' },
    { id: nextId('blk'), type: 'forward', param: '1' },
    { id: nextId('blk'), type: 'turn_right', param: '' },
    { id: nextId('blk'), type: 'inc_counter', param: '1' },
    { id: nextId('blk'), type: 'repeat_end', param: '' },
    { id: nextId('blk'), type: 'beep', param: '660' },
    { id: nextId('blk'), type: 'print', param: 'Patrulla completada' },
  ];
}

class Store {
  constructor() {
    this.listeners = new Map();
    const initialClasses = createDefaultClasses();
    this.state = {
      activeTab: 'train',
      aiReady: false,
      aiBackend: 'cargando',
      modelTrained: false,
      isTraining: false,
      trainedClassIds: [],
      trainedClassNames: [],
      trainedClassColors: [],
      classes: initialClasses,
      trainingHistory: { loss: [], acc: [] },
      lastMetrics: { loss: null, acc: null, epochs: 0 },
      // Inference
      inferenceRunning: false,
      confidenceThreshold: 0.75,
      smoothingFactor: 0.35,
      voiceFeedback: false,
      lastPrediction: null, // { classId, className, color, confidence, probabilities: [{id,name,color,prob}] }
      // Program with Camera
      classMappings: createDefaultMappings(initialClasses),
      programBlocks: createDefaultProgram(),
      holdMs: 600,
      reactiveMode: false,
      recordWithCam: false,
      programRunning: false,
      programLooping: false,
      activeBlockIndex: -1,
      waitingForClassId: null,
    };
  }

  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event)?.delete(fn);
  }

  emit(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload, this.state);
      } catch (err) {
        console.error(`[Store:${event}] listener error`, err);
      }
    }
  }

  set(partial, eventName = 'change') {
    Object.assign(this.state, partial);
    this.emit(eventName, partial);
  }

  addClass(name) {
    const idx = this.state.classes.length;
    const color = CLASS_PALETTE[idx % CLASS_PALETTE.length];
    const cls = {
      id: nextId('cls'),
      name: name || `Clase ${String.fromCharCode(65 + (idx % 26))}`,
      color,
      samples: [],
    };
    this.state.classes.push(cls);
    this.state.classMappings[cls.id] = { command: 'print', param: `Detectado: ${cls.name}` };
    this.emit('classes-changed');
    return cls;
  }

  renameClass(classId, newName) {
    const cls = this.state.classes.find((c) => c.id === classId);
    if (!cls) return;
    cls.name = newName.trim() || cls.name;
    // Also update trainedClassNames if this class was part of trained model
    const trainedIdx = this.state.trainedClassIds.indexOf(classId);
    if (trainedIdx !== -1) {
      this.state.trainedClassNames[trainedIdx] = cls.name;
    }
    this.emit('classes-changed');
  }

  clearClassSamples(classId) {
    const cls = this.state.classes.find((c) => c.id === classId);
    if (!cls) return;
    cls.samples = [];
    this.emit('classes-changed');
  }

  deleteClass(classId) {
    if (this.state.classes.length <= 2) return false;
    this.state.classes = this.state.classes.filter((c) => c.id !== classId);
    delete this.state.classMappings[classId];
    this.emit('classes-changed');
    return true;
  }

  resetAllClasses() {
    this.state.classes = createDefaultClasses();
    this.state.classMappings = createDefaultMappings(this.state.classes);
    this.state.modelTrained = false;
    this.state.trainedClassIds = [];
    this.state.trainedClassNames = [];
    this.state.trainedClassColors = [];
    this.state.trainingHistory = { loss: [], acc: [] };
    this.state.lastMetrics = { loss: null, acc: null, epochs: 0 };
    this.emit('classes-changed');
    this.emit('model-changed');
  }

  getTotalSamples() {
    return this.state.classes.reduce((acc, c) => acc + c.samples.length, 0);
  }
}

export const store = new Store();
