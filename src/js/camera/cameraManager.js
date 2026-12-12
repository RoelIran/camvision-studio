/**
 * Unified CameraManager supporting:
 * 1. Real webcam / mobile front & back cameras via getUserMedia + device selector
 * 2. Uploaded static photo testing mode
 * 3. Built-in Virtual Camera with real visual cards (for devices without webcam / demos)
 */

export const VIRTUAL_CARDS = [
  { id: 'arrow_up', label: 'Avanzar', icon: 'arrow-up', bg: '#072a40', accent: '#38bdf8', shape: 'arrow_up' },
  { id: 'turn_right', label: 'Girar Der', icon: 'turn-right', bg: '#271242', accent: '#c084fc', shape: 'turn_right' },
  { id: 'turn_left', label: 'Girar Izq', icon: 'turn-left', bg: '#08332c', accent: '#34d399', shape: 'turn_left' },
  { id: 'stop', label: 'Alerta', icon: 'octagon', bg: '#3f0c14', accent: '#fb7185', shape: 'stop' },
  { id: 'neutral', label: 'Neutro', icon: 'stop', bg: '#111827', accent: '#64748b', shape: 'neutral' },
];

class CameraManager {
  constructor() {
    this.mode = 'idle'; // 'idle' | 'webcam' | 'virtual' | 'photo'
    this.stream = null;
    this.facingMode = 'environment'; // Mobile-first default (back camera), falls back smoothly
    this.selectedDeviceId = '';
    this.mirrored = false;
    this.devices = [];

    // Virtual camera state
    this.virtualCardId = VIRTUAL_CARDS[0].id;
    this.virtualLoopId = null;
    this.virtualCanvas = document.createElement('canvas');
    this.virtualCanvas.width = 320;
    this.virtualCanvas.height = 240;

    // Static test photo canvas
    this.photoCanvas = document.createElement('canvas');
    this.photoCanvas.width = 320;
    this.photoCanvas.height = 240;

    // Registered view targets: [{ video, canvas, placeholder, virtualControls }]
    this.targets = [];
    this.onChangeCallbacks = new Set();
  }

  registerTarget(target) {
    this.targets.push(target);
    this._syncTargets();
  }

  onChange(cb) {
    this.onChangeCallbacks.add(cb);
    return () => this.onChangeCallbacks.delete(cb);
  }

  _notify() {
    for (const cb of this.onChangeCallbacks) {
      cb({
        mode: this.mode,
        facingMode: this.facingMode,
        mirrored: this.mirrored,
        devices: this.devices,
        selectedDeviceId: this.selectedDeviceId,
        virtualCardId: this.virtualCardId,
      });
    }
  }

  isSecureContextForCamera() {
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
    return window.isSecureContext || isLocal;
  }

  async listDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      this.devices = all.filter((d) => d.kind === 'videoinput');
      this._notify();
      return this.devices;
    } catch {
      return [];
    }
  }

  async startWebcam({ deviceId = '', facingMode = null } = {}) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Este navegador no soporta acceso a cámara (getUserMedia). Usa HTTPS o el modo Cámara Virtual.');
    }

    if (facingMode) this.facingMode = facingMode;
    if (deviceId !== undefined) this.selectedDeviceId = deviceId;

    this.stopVirtualLoop();
    this._stopStreamOnly();

    const videoConstraints = this.selectedDeviceId
      ? { deviceId: { exact: this.selectedDeviceId }, width: { ideal: 640 }, height: { ideal: 480 } }
      : { facingMode: { ideal: this.facingMode }, width: { ideal: 640 }, height: { ideal: 480 } };

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
    } catch (err) {
      // Fallback to generic video: true if facingMode/deviceId fails on desktop
      if (err.name === 'OverconstrainedError' || err.name === 'NotFoundError') {
        this.selectedDeviceId = '';
        this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } else {
        throw err;
      }
    }

    // Detect actual facing mode for smart mirroring (mirror front camera, not back)
    const track = this.stream.getVideoTracks()[0];
    const settings = track?.getSettings?.() || {};
    if (settings.facingMode === 'user') {
      this.facingMode = 'user';
      this.mirrored = true;
    } else if (settings.facingMode === 'environment') {
      this.facingMode = 'environment';
      this.mirrored = false;
    }
    if (settings.deviceId) {
      this.selectedDeviceId = settings.deviceId;
    }

    this.mode = 'webcam';
    await this.listDevices();
    this._syncTargets();
    this._notify();
    return this.stream;
  }

  async toggleFacingMode() {
    if (this.mode !== 'webcam') {
      return this.startWebcam({ facingMode: this.facingMode });
    }
    const nextFacing = this.facingMode === 'environment' ? 'user' : 'environment';
    this.selectedDeviceId = '';
    return this.startWebcam({ deviceId: '', facingMode: nextFacing });
  }

  toggleMirror() {
    this.mirrored = !this.mirrored;
    this._syncTargets();
    this._notify();
  }

  startVirtualCamera(cardId = null) {
    if (cardId) this.virtualCardId = cardId;
    this._stopStreamOnly();
    this.mode = 'virtual';
    this._syncTargets();
    this._startVirtualLoop();
    this._notify();
  }

  setVirtualCard(cardId) {
    this.virtualCardId = cardId;
    if (this.mode === 'virtual') {
      this._renderVirtualFrame(performance.now());
    }
    this._notify();
  }

  async showUploadedPhoto(file) {
    const img = await this._loadImageFile(file);
    const ctx = this.photoCanvas.getContext('2d');
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, this.photoCanvas.width, this.photoCanvas.height);

    // Cover-fit image into 320x240 canvas
    const scale = Math.max(this.photoCanvas.width / img.width, this.photoCanvas.height / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (this.photoCanvas.width - w) / 2, (this.photoCanvas.height - h) / 2, w, h);

    this.stopVirtualLoop();
    this.mode = 'photo';
    this._syncTargets();
    this._drawPhotoToTargets();
    this._notify();
    return this.photoCanvas;
  }

  async imageFileToCanvas(file) {
    const img = await this._loadImageFile(file);
    const canvas = document.createElement('canvas');
    canvas.width = 224;
    canvas.height = 224;
    const ctx = canvas.getContext('2d');
    const scale = Math.max(224 / img.width, 224 / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (224 - w) / 2, (224 - h) / 2, w, h);
    return canvas;
  }

  _loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = (e) => {
        URL.revokeObjectURL(url);
        reject(e);
      };
      img.src = url;
    });
  }

  isActive() {
    return this.mode !== 'idle';
  }

  /**
   * Returns an HTMLVideoElement or HTMLCanvasElement ready for MobileNet inference.
   */
  getFrameSource() {
    if (this.mode === 'virtual') {
      return this.virtualCanvas;
    }
    if (this.mode === 'photo') {
      return this.photoCanvas;
    }
    if (this.mode === 'webcam') {
      // Pick the first ready video element
      const readyVideo = this.targets
        .map((t) => t.video)
        .find((v) => v && v.readyState >= 2 && v.videoWidth > 0);
      return readyVideo || null;
    }
    return null;
  }

  /**
   * Captures a square thumbnail dataURL for UI display.
   */
  captureThumbnail(source = null, size = 72) {
    const src = source || this.getFrameSource();
    if (!src) return '';
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    const sw = src.videoWidth || src.width;
    const sh = src.videoHeight || src.height;
    const side = Math.min(sw, sh);
    const sx = (sw - side) / 2;
    const sy = (sh - side) / 2;
    if (this.mode === 'webcam' && this.mirrored) {
      ctx.translate(size, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(src, sx, sy, side, side, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.72);
  }

  stop() {
    this.stopVirtualLoop();
    this._stopStreamOnly();
    this.mode = 'idle';
    this._syncTargets();
    this._notify();
  }

  _stopStreamOnly() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  stopVirtualLoop() {
    if (this.virtualLoopId) {
      cancelAnimationFrame(this.virtualLoopId);
      this.virtualLoopId = null;
    }
  }

  _syncTargets() {
    for (const t of this.targets) {
      if (this.mode === 'webcam' && this.stream) {
        if (t.video.srcObject !== this.stream) {
          t.video.srcObject = this.stream;
          t.video.play().catch(() => {});
        }
        t.video.classList.remove('hidden');
        t.video.classList.toggle('mirrored', this.mirrored);
        t.canvas.classList.add('hidden');
        t.placeholder.classList.add('hidden');
        t.virtualControls?.classList.add('hidden');
      } else if (this.mode === 'virtual' || this.mode === 'photo') {
        t.video.classList.add('hidden');
        t.canvas.classList.remove('hidden');
        t.placeholder.classList.add('hidden');
        t.virtualControls?.classList.toggle('hidden', this.mode !== 'virtual');
      } else {
        t.video.srcObject = null;
        t.video.classList.add('hidden');
        t.canvas.classList.add('hidden');
        t.placeholder.classList.remove('hidden');
        t.virtualControls?.classList.add('hidden');
      }
    }
  }

  _drawPhotoToTargets() {
    for (const t of this.targets) {
      const ctx = t.canvas.getContext('2d');
      ctx.drawImage(this.photoCanvas, 0, 0, t.canvas.width, t.canvas.height);
    }
  }

  _startVirtualLoop() {
    this.stopVirtualLoop();
    const tick = (now) => {
      if (this.mode !== 'virtual') return;
      this._renderVirtualFrame(now);
      for (const t of this.targets) {
        if (!t.canvas.classList.contains('hidden')) {
          const ctx = t.canvas.getContext('2d');
          ctx.drawImage(this.virtualCanvas, 0, 0, t.canvas.width, t.canvas.height);
        }
      }
      this.virtualLoopId = requestAnimationFrame(tick);
    };
    this.virtualLoopId = requestAnimationFrame(tick);
  }

  /**
   * Renders rich, animated synthetic visual cards with subtle natural motion
   * so MobileNet learns robust visual features.
   */
  _renderVirtualFrame(now = 0) {
    const card = VIRTUAL_CARDS.find((c) => c.id === this.virtualCardId) || VIRTUAL_CARDS[0];
    const ctx = this.virtualCanvas.getContext('2d');
    const w = this.virtualCanvas.width;
    const h = this.virtualCanvas.height;

    const t = now * 0.002;
    const dx = Math.sin(t * 1.3) * 8;
    const dy = Math.cos(t * 1.1) * 6;
    const rot = Math.sin(t * 0.9) * 0.06;

    // Background gradient
    const grad = ctx.createRadialGradient(w / 2 + dx, h / 2 + dy, 20, w / 2, h / 2, w * 0.75);
    grad.addColorStop(0, card.bg);
    grad.addColorStop(1, '#04070f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle background pattern unique per card
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(w / 2 + dx, h / 2 + dy);
    ctx.rotate(rot);

    // Outer card frame
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = card.accent;
    ctx.lineWidth = 4;
    this._roundRect(ctx, -95, -80, 190, 160, 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = card.accent;
    ctx.strokeStyle = card.accent;

    if (card.shape === 'arrow_up') {
      ctx.beginPath();
      ctx.moveTo(0, -56);
      ctx.lineTo(48, 4);
      ctx.lineTo(20, 4);
      ctx.lineTo(20, 52);
      ctx.lineTo(-20, 52);
      ctx.lineTo(-20, 4);
      ctx.lineTo(-48, 4);
      ctx.closePath();
      ctx.fill();
    } else if (card.shape === 'turn_right') {
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 12, 42, Math.PI, -0.15, false);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(56, 2);
      ctx.lineTo(24, -22);
      ctx.lineTo(24, 24);
      ctx.closePath();
      ctx.fill();
    } else if (card.shape === 'turn_left') {
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 12, 42, 0, Math.PI + 0.15, true);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-56, 2);
      ctx.lineTo(-24, -22);
      ctx.lineTo(-24, 24);
      ctx.closePath();
      ctx.fill();
    } else if (card.shape === 'stop') {
      ctx.beginPath();
      const r = 52;
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI / 8) + (i * Math.PI) / 4;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 26px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('STOP', 0, 2);
    } else {
      // Neutral minimal crosshairs
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-36, 0);
      ctx.lineTo(36, 0);
      ctx.moveTo(0, -36);
      ctx.lineTo(0, 36);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    // Label tag at bottom
    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.fillRect(10, h - 28, 150, 20);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 11px JetBrains Mono, monospace';
    ctx.fillText(`VIRTUAL · ${card.label.toUpperCase()}`, 16, h - 14);
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}

export const cameraManager = new CameraManager();
