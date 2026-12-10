# CamVision Studio

**CamVision Studio** es una aplicación web completa, *mobile-first* y lista para desplegar con HTTPS que permite:

1. **Capturar imágenes con cámara y entrenar una red neuronal profunda** (Transfer Learning en tiempo real usando **TensorFlow.js + MobileNet v2**).
2. **Abrirla desde el celular** con soporte para cámara frontal/trasera, selector de dispositivos, subida de imágenes y cámara virtual de pruebas.
3. **Programar con la cámara**, asignando gestos, objetos o tarjetas visuales detectadas en vivo a comandos y bloques de programación ejecutables en un escenario interactivo con consola en tiempo real.

---

## 1. Arquitectura y Stack

CamVision Studio está diseñada como una **aplicación web estática modular (Zero-Build ES Modules)** que ejecuta toda la visión por computadora **100% en el navegador del usuario** (WebGL / CPU fallback):

- **Frontend Mobile-First:** HTML5 semántico, CSS modular (`tokens.css`, `layout.css`, `components.css`), barra de navegación inferior en teléfono, botones grandes táctiles y manifiesto PWA (`manifest.webmanifest`) para instalarla en la pantalla de inicio.
- **Motor de IA (Deep Learning en cliente):**
  - Backbone preentrenado: **MobileNet v2** (`@tensorflow-models/mobilenet@2.1.1`) para extraer *embeddings* profundos normalizados (L2).
  - Cabezal entrenable en **TensorFlow.js 4.22**: `Dense(128, ReLU)` → `Dropout(0.25)` → `Dense(N clases, Softmax)` con optimizador **Adam** y entropía cruzada categórica.
  - Entrenamiento y detección a baja latencia directamente en el celular, sin enviar fotos ni video a servidores externos (máxima privacidad).
- **Persistencia del Modelo:**
  - Auto-guardado y carga en **IndexedDB** del navegador (`indexeddb://camvision-studio-classifier`) para no perder el modelo al recargar.
  - Exportación e importación de un **único archivo `.json` portable** (topología + pesos en Base64 + clases + mapa de comandos + secuencia de bloques), ideal para entrenar en PC y cargar en el celular o compartirlo.
- **Despliegue con HTTPS:** Configuraciones listas para **Vercel** (`vercel.json`), **Netlify** (`netlify.toml`), **Render** (`render.yaml`) y **Docker + Nginx** (`Dockerfile`, `nginx.conf`).

### Estructura de Carpetas

```text
├── index.html                    # SPA principal (Entrenar, Detectar, Programar, Modelo)
├── manifest.webmanifest          # Configuración PWA para celular
├── assets/
│   └── icon.svg                  # Ícono vectorial
├── src/
│   ├── css/
│   │   ├── tokens.css            # Variables de diseño y tema oscuro de estudio
│   │   ├── layout.css            # Grid responsivo y navegación móvil/escritorio
│   │   └── components.css        # HUD de cámara, tarjetas, bloques, simulador y consola
│   └── js/
│       ├── main.js               # Bootstrap, inferencia en vivo, persistencia y diagnóstico HTTPS
│       ├── state/store.js        # Estado centralizado reactivo
│       ├── camera/cameraManager.js # getUserMedia, frontal/trasera, fotos y Cámara Virtual
│       ├── ml/visionEngine.js    # TensorFlow.js + MobileNet v2 + Transfer Learning + I/O
│       ├── studio/
│       │   ├── trainerView.js    # Captura en ráfaga, clases, épocas y gráfica Loss/Accuracy
│       │   ├── liveView.js       # Detección en vivo con HUD, umbral, suavizado y voz
│       │   └── programView.js    # Programar con la cámara, intérprete de bloques y robot 2D
│       └── utils/
│           ├── audio.js          # Web Audio API + síntesis de voz
│           └── chart.js          # Gráfica 2D en tiempo real de pérdida y precisión
├── scripts/
│   ├── dev_server.py             # Servidor local HTTP y HTTPS (--https) con detección de IP LAN
│   └── start-local.ps1           # Lanzador rápido para Windows PowerShell
├── vercel.json                   # Despliegue en Vercel
├── netlify.toml                  # Despliegue en Netlify
├── render.yaml                   # Despliegue en Render
├── Dockerfile                    # Contenedor Nginx para producción
├── nginx.conf                    # Configuración Nginx
└── package.json                  # Scripts de ayuda
```

---

## 2. Cómo Ejecutar en Local

No necesitas instalar dependencias pesadas ni compilar nada (solo **Python 3** para servir los archivos estáticos):

### En Windows (PowerShell)
```powershell
.\scripts\start-local.ps1
```
O directamente con Python:
```bash
python scripts/dev_server.py --port 8080
```
Abre en tu navegador: **`http://localhost:8080`**

### Enlace público HTTPS instantáneo para abrir en tu celular (con `pinggy`)
Instala la dependencia ligera (solo una vez):
```bash
python -m pip install -r requirements.txt
```
Y ejecuta:
```bash
python scripts/dev_server.py --port 8080 --tunnel
```
(O en Windows PowerShell: `.\scripts\share-mobile.ps1`).  
Usa **Pinggy** sobre TLS puerto 443 (compatible incluso con firewalls escolares/corporativos) y genera al instante una URL pública válida `https://xxxx.free.pinggy.net` que funciona directamente en **Chrome (Android)** y **Safari (iOS)** con acceso completo a la cámara frontal y trasera.

### Alternativa: HTTPS local para probar desde tu celular en la misma red Wi-Fi
```bash
python scripts/dev_server.py --port 8443 --https
```
1. El servidor mostrará tu dirección local, por ejemplo `https://192.168.1.45:8443`.
2. Ábrela en **Chrome (Android)** o **Safari (iOS)** desde tu teléfono conectado al mismo Wi-Fi.
3. Acepta el aviso de certificado autofirmado (*Avanzado → Continuar*) y concede permiso de cámara.

---

## 3. Cómo Publicarlo en la Web con HTTPS (Recomendado para Celular)

Los navegadores móviles **exigen HTTPS** para habilitar `navigator.mediaDevices.getUserMedia`. Cualquiera de estas opciones publica CamVision Studio con HTTPS válido en menos de 2 minutos:

### Opción A: Vercel (más rápida)
```bash
npx vercel --prod
```
O sube el repositorio a GitHub e impórtalo en [vercel.com](https://vercel.com) (detecta automáticamente `vercel.json`).

### Opción B: Netlify (sin terminal)
1. Entra a [app.netlify.com/drop](https://app.netlify.com/drop).
2. Arrastra la carpeta completa del proyecto.
3. Netlify te dará al instante una URL `https://tu-sitio.netlify.app` lista para abrir en el celular.

### Opción C: Render
Sube el proyecto a GitHub y crea un **Blueprint** o **Static Site** usando `render.yaml`.

### Opción D: Docker (servidor propio / VPS)
```bash
docker build -t camvision-studio .
docker run -d -p 8080:80 --name camvision camvision-studio
```
Coloca un proxy inverso con TLS (Caddy, Traefik o Nginx + Let's Encrypt) delante para habilitar HTTPS.

---

## 4. Guía de Uso

### Paso 1: Entrenar con la Cámara (Pestaña `📸 Entrenar`)
1. Pulsa **Activar Cámara** (puedes alternar entre cámara **Frontal/Trasera** con `🔄 Frontal/Trasera`, o elegir **Cámara Virtual** si deseas probar sin webcam).
2. Renombra o crea nuevas clases con **+ Nueva Clase** (por ejemplo: *Mano Abierta*, *Puño*, *Tarjeta Verde*, *Fondo / Neutro*).
3. Mantén presionado **📸 Mantener para Capturar Ráfaga** para tomar 15–30 muestras por clase (también puedes pulsar **+1** o subir imágenes con **📁 Subir**).
4. Ajusta **Épocas** y **Learning Rate**, y pulsa **🚀 Entrenar Modelo**. Verás el progreso, pérdida (*Loss*), precisión y la gráfica de aprendizaje en tiempo real.
   - *Tip:* Si quieres ver el flujo completo en segundos sin cámara física, pulsa **⚡ Demo Rápida**.

### Paso 2: Inferencia en Vivo en el Celular (Pestaña `🎯 Detectar`)
1. Cambia a **🎯 Detectar** y pulsa **▶ Iniciar Detección**.
2. El HUD sobre el video muestra la clase detectada, nivel de confianza, FPS y barras Softmax en vivo.
3. Ajusta el **umbral de confianza**, el **suavizado temporal**, activa **🔊 Voz / Sonido** o prueba una imagen estática con **🖼️ Probar con Foto**.

### Paso 3: Programar con la Cámara (Pestaña `🧩 Programar`)
Tienes **tres formas** de programar usando visión por computadora:

1. **Control en Vivo (Modo Reactivo):**
   - En **🎛️ Mapa: Clase de Cámara → Acción**, asigna a cada clase un comando (*Avanzar*, *Retroceder*, *Girar Derecha*, *Girar Izquierda*, *Imprimir mensaje*, *Cambiar estado*, *Sumar contador*, *Emitir sonido*).
   - Pulsa **⚡ Activar Control en Vivo**. Al mostrar un gesto/objeto y sostenerlo durante el tiempo anti-rebotes configurado, el robot del escenario ejecuta la acción y la registra en la consola.
2. **Grabar un Programa Visual usando Gestos:**
   - Pulsa **⏺️ Grabar Bloques con Cámara**. Cada clase que muestres a la cámara agrega automáticamente su bloque correspondiente a la secuencia visual.
3. **Secuencia Visual con Flujo de Control:**
   - Agrega bloques como **`🔁 Repetir N veces` / `🔚 Fin Repetir`**, **`👁️ Esperar Clase`** (pausa el programa hasta que la cámara detecte esa clase), **`❓ Si Cámara =`** (condicional en vivo), **`💬 Imprimir`**, **`🚦 Cambiar Estado`** y más.
   - Ejecuta con **▶ Ejecutar**, **⏭ Paso a paso** o **🔁 En Bucle**, observando el escenario interactivo y la **💻 Consola de Ejecución** en tiempo real.

### Paso 4: Guardar y Compartir el Modelo (Pestaña `💾 Modelo & Móvil`)
- El modelo se guarda automáticamente en **IndexedDB** al terminar de entrenar y se restaura al recargar la página.
- Usa **⬇️ Exportar Modelo (.json)** para descargar tu red neuronal entrenada junto con tus clases y bloques de programación, y **⬆️ Importar Modelo (.json)** para cargarlo en tu teléfono u otro navegador.
