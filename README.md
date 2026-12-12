# Detección de peatones — UCV

**Sistema inteligente basado en YOLO para la detección y el conteo automatizado de peatones en Lima Metropolitana, 2026** (Universidad César Vallejo).

Nombre visible en la app: **Detección de peatones**; nombre corto al instalarla en el celular: **Detección UCV**. El proyecto parte de *CamVision Studio* y conserva su código.

Es una aplicación web completa, *mobile-first* y lista para desplegar con HTTPS que permite:

1. **Capturar imágenes con cámara y entrenar una red neuronal profunda** (Transfer Learning en tiempo real usando **TensorFlow.js + MobileNet v2**).
2. **Abrirla desde el celular** con soporte para cámara frontal/trasera, selector de dispositivos, subida de imágenes y cámara virtual de pruebas.
3. **Programar con la cámara**, asignando gestos, objetos o tarjetas visuales detectadas en vivo a comandos y bloques de programación ejecutables en un escenario interactivo con consola en tiempo real.
4. **Contar peatones distintos** en una imagen, un video subido o la cámara en vivo, con el detector **YOLO11n** (ONNX Runtime Web) y un rastreador multi-objetivo que asigna un ID estable a cada peatón.

### Diseño (UCV)

- **Colores corporativos de la UCV** (tomados de https://www.ucv.edu.pe/programas/pregrados): fondo claro `#ededed`, tarjetas blancas, texto azul marino `#243659`, acento azul `#002b9d` y acción principal en rojo `#E30512`. Todo el texto cumple WCAG AA (4,5:1). Detalle y fuentes en `design/ucv-brand.md`.
- **Precarga** con el emblema oficial de la UCV y el progreso real de la carga de YOLO11n; si falla la red ofrece *Reintentar* o *Continuar a Entrenar*.
- **Íconos de línea** en SVG (geometría estilo Lucide, licencia ISC) en lugar de emojis.
- Maquetas y alternativas de diseño en `design/mobile-redesign/` (se implementó la dirección *02 · Tarjetas con presets*).

---

## 1. Arquitectura y Stack

CamVision Studio está diseñada como una **aplicación web estática modular (Zero-Build ES Modules)** que ejecuta toda la visión por computadora **100% en el navegador del usuario** (WebGL / CPU fallback):

- **Frontend Mobile-First:** HTML5 semántico, CSS modular (`tokens.css`, `layout.css`, `components.css`), barra de navegación inferior en teléfono, botones táctiles de 40–44 px o más y manifiesto PWA (`manifest.webmanifest`) para instalarla en la pantalla de inicio. Tipografía del sistema (Arial), sin fuentes externas.
- **Motor de IA (Deep Learning en cliente):**
  - Backbone preentrenado: **MobileNet v2** (modelo de grafo descargado directamente de Google Cloud Storage; respaldo: MobileNet v1 0.25) para extraer *embeddings* profundos normalizados (L2).
  - Cabezal entrenable en **TensorFlow.js 4.22**: `Dense(128, ReLU)` → `Dropout(0.2)` → `Dense(N clases, Softmax)` con optimizador **Adam** y entropía cruzada categórica.
  - Entrenamiento y detección a baja latencia directamente en el celular, sin enviar fotos ni video a servidores externos (máxima privacidad).
- **Persistencia del Modelo:**
  - Auto-guardado y carga en **IndexedDB** del navegador (`indexeddb://camvision-studio-classifier`) para no perder el modelo al recargar.
  - Exportación e importación de un **único archivo `.json` portable** (topología + pesos en Base64 + clases + mapa de comandos + secuencia de bloques), ideal para entrenar en PC y cargar en el celular o compartirlo.
- **Despliegue con HTTPS:** Configuraciones listas para **Vercel** (`vercel.json`), **Netlify** (`netlify.toml`), **Render** (`render.yaml`) y **Docker + Nginx** (`Dockerfile`, `nginx.conf`).

### Estructura de Carpetas

```text
├── index.html                    # SPA principal (Detectar peatones, Entrenar; Clasificar/Programar/Modelo ocultas) + sprite de íconos + precarga
├── manifest.webmanifest          # Configuración PWA para celular (nombre corto "Detección UCV")
├── assets/
│   ├── icon.svg                  # Ícono vectorial de la app (favicon)
│   ├── ucv-logo.svg              # Emblema oficial de la UCV (encabezado y precarga)
│   └── models/yolo11n.onnx       # Detector YOLO11n (Ultralytics, COCO)
├── src/
│   ├── css/
│   │   ├── tokens.css            # Variables de diseño: paleta corporativa UCV, tema claro
│   │   ├── layout.css            # Grid responsivo y navegación móvil/escritorio
│   │   └── components.css        # HUD de cámara, tarjetas, bloques, simulador y consola
│   └── js/
│       ├── main.js               # Bootstrap, inferencia en vivo, persistencia y diagnóstico HTTPS
│       ├── state/store.js        # Estado centralizado reactivo
│       ├── camera/cameraManager.js # getUserMedia, frontal/trasera, fotos y Cámara Virtual
│       ├── ml/visionEngine.js    # TensorFlow.js + MobileNet v2 + Transfer Learning + I/O
│       ├── studio/
│       │   ├── countView.js      # Detectar: conteo de peatones, modos Rápido/Equilibrado/Preciso, CSV
│       │   ├── trainerView.js    # Entrenar: pasos, clases, captura en ráfaga, motivo si no se puede entrenar
│       │   ├── splash.js         # Precarga con logo UCV y progreso real de YOLO11n
│       │   ├── liveView.js       # (oculta) Clasificación en vivo con HUD, umbral, suavizado y voz
│       │   └── programView.js    # (oculta) Programar con la cámara, intérprete de bloques y robot 2D
│       ├── ml/personDetector.js, yoloPostprocess.js, tracker.js  # YOLO11n + NMS + rastreador
│       └── utils/
│           ├── audio.js          # Web Audio API + síntesis de voz
│           ├── chart.js          # Gráficas 2D (pérdida/precisión y peatones en el tiempo)
│           └── icons.js          # Helper icon(name) para el sprite de íconos de línea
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

> **Navegación visible:** la app muestra solo dos pestañas: **Detectar** (detección y conteo de peatones con YOLO11n, página principal al abrir la app, después de la precarga) y **Entrenar**. Las pestañas de clasificación en vivo, **🧩 Programar** y **💾 Modelo & Móvil** están ocultas en la interfaz; su código sigue en el proyecto (para mostrarlas de nuevo, quita la clase `hidden` de sus botones `data-tab` en `index.html`). El modelo entrenado se sigue guardando y restaurando automáticamente en IndexedDB.

### Paso 1: Entrenar con la Cámara (Pestaña `Entrenar`)
Arriba se ven tres pasos (**Clases → Capturar → Entrenar**) que se marcan a medida que avanzas.

1. Pulsa **Activar cámara** (puedes alternar **Frontal/Trasera**, elegir el dispositivo, usar la **Cámara virtual** de pruebas o el **Espejo**).
2. En **Tus clases**, renombra las clases o crea nuevas con **Agregar clase** (por ejemplo: *Mano abierta*, *Puño*, *Fondo*). Cada fila muestra cuántas fotos tiene y si ya alcanza (✓ desde 2 fotos).
3. Mantén presionado **Capturar** en una clase para tomar fotos en ráfaga (también **+1** o **Subir** imágenes). Los botones de cada fila permiten vaciar las fotos o borrar la clase.
4. Pulsa **Entrenar modelo**. Si todavía no se puede, debajo del botón se indica qué clases necesitan fotos. Verás el progreso, la pérdida (*Loss*), la precisión y la gráfica de aprendizaje.
   - En **Ajustes de entrenamiento** están las **Épocas**, el **Learning Rate** y la **Demo rápida (sin cámara)**, que entrena en segundos con la cámara virtual.

### Paso 2: Inferencia en Vivo en el Celular (Pestaña `🎯 Clasificar`, oculta)
1. Cambia a **🎯 Clasificar** y pulsa **▶ Iniciar Detección**.
2. El HUD sobre el video muestra la clase detectada, nivel de confianza, FPS y barras Softmax en vivo.
3. Ajusta el **umbral de confianza**, el **suavizado temporal**, activa **🔊 Voz / Sonido** o prueba una imagen estática con **🖼️ Probar con Foto**.

### Paso 2b: Detectar y Contar Peatones (Pestaña `Detectar`, página principal)
Esta pestaña no necesita entrenamiento: usa **YOLO11n** preentrenado en COCO (clase `person`), servido desde `assets/models/yolo11n.onnx` (~11 MB, archivo oficial de Ultralytics) y ejecutado con **ONNX Runtime Web** (WebGPU si el navegador lo soporta, si no WASM). La primera vez, la **precarga** muestra el avance de la descarga.

1. Arriba están las métricas: **Peatones distintos**, **Ahora** (en escena) y **Máx. a la vez**.
2. Elige una fuente con los botones grandes **Cámara**, **Video** o **Foto**; la fuente activa queda resaltada en rojo.
3. **Foto:** el conteo es el número de peatones detectados.
4. **Video / cámara:** cada detección se asocia entre cuadros con un rastreador tipo ByteTrack (IoU + velocidad, más distancia entre centros si el peatón se mueve rápido). Un peatón se cuenta **una sola vez**, cuando su pista se confirma tras N cuadros; así los falsos positivos de un cuadro no inflan el conteo.
   - El video se recorre por búsqueda a una tasa fija (5/10/15 cuadros/s), así que el resultado no depende de la velocidad del equipo.
5. **Modo de detección:**

   | Modo | Resolución de entrada | Muestreo de video |
   |---|---|---|
   | Rápido (celulares lentos) | 320 px | 5 cuadros/s |
   | **Equilibrado** (por defecto) | 640 px | 10 cuadros/s |
   | Preciso (más lento) | 640 px | 15 cuadros/s |

   Los modos solo completan esos dos ajustes. En **Ajustes avanzados** están los seis controles (confianza mínima, IoU de NMS, resolución, muestreo, cuadros para confirmar y memoria al desaparecer); si los cambias a mano el modo pasa a *personalizado*.
6. **Peatones en el tiempo:** gráfica, **Reiniciar** y **Descargar CSV** (`conteo-peatones-<fecha>.csv`, columnas `tiempo_s,peatones_en_escena,peatones_distintos_acumulados`).

**Limitaciones:** si un peatón sale de cuadro (o queda oculto) más tiempo que la memoria configurada y vuelve, se cuenta de nuevo (no hay re-identificación por apariencia). En multitudes muy densas el detector pierde peatones muy tapados.

**Licencia del modelo:** YOLO11 de Ultralytics se distribuye bajo **AGPL-3.0**; si publicas la app, su código también debe ser abierto (o usar una licencia comercial de Ultralytics).

### Paso 3: Programar con la Cámara (Pestaña `🧩 Programar`, oculta)
Tienes **tres formas** de programar usando visión por computadora:

1. **Control en Vivo (Modo Reactivo):**
   - En **🎛️ Mapa: Clase de Cámara → Acción**, asigna a cada clase un comando (*Avanzar*, *Retroceder*, *Girar Derecha*, *Girar Izquierda*, *Imprimir mensaje*, *Cambiar estado*, *Sumar contador*, *Emitir sonido*).
   - Pulsa **⚡ Activar Control en Vivo**. Al mostrar un gesto/objeto y sostenerlo durante el tiempo anti-rebotes configurado, el robot del escenario ejecuta la acción y la registra en la consola.
2. **Grabar un Programa Visual usando Gestos:**
   - Pulsa **⏺️ Grabar Bloques con Cámara**. Cada clase que muestres a la cámara agrega automáticamente su bloque correspondiente a la secuencia visual.
3. **Secuencia Visual con Flujo de Control:**
   - Agrega bloques como **`🔁 Repetir N veces` / `🔚 Fin Repetir`**, **`👁️ Esperar Clase`** (pausa el programa hasta que la cámara detecte esa clase), **`❓ Si Cámara =`** (condicional en vivo), **`💬 Imprimir`**, **`🚦 Cambiar Estado`** y más.
   - Ejecuta con **▶ Ejecutar**, **⏭ Paso a paso** o **🔁 En Bucle**, observando el escenario interactivo y la **💻 Consola de Ejecución** en tiempo real.

### Paso 4: Guardar y Compartir el Modelo (Pestaña `💾 Modelo & Móvil`, oculta)
- El modelo se guarda automáticamente en **IndexedDB** al terminar de entrenar y se restaura al recargar la página.
- Usa **⬇️ Exportar Modelo (.json)** para descargar tu red neuronal entrenada junto con tus clases y bloques de programación, y **⬆️ Importar Modelo (.json)** para cargarlo en tu teléfono u otro navegador.
