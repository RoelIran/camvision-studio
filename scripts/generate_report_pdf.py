#!/usr/bin/env python3
"""
Genera el informe técnico en PDF del proyecto CamVision Studio
para la asignatura de Machine Learning.
"""

from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.graphics.shapes import Drawing, Line, Polygon, Rect, String
from reportlab.platypus import (
    HRFlowable,
    KeepTogether,
    ListFlowable,
    ListItem,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

ROOT_DIR = Path(__file__).resolve().parent.parent
OUTPUT_PDF = ROOT_DIR / "Informe_CamVision_Studio_ML.pdf"

# Paleta sobria académica
NAVY = colors.HexColor("#1B365D")
SLATE = colors.HexColor("#334155")
TEXT = colors.HexColor("#1E293B")
MUTED = colors.HexColor("#64748B")
LIGHT_BG = colors.HexColor("#F1F5F9")
ALT_ROW = colors.HexColor("#F8FAFC")
BORDER = colors.HexColor("#CBD5E1")
ACCENT_BLUE = colors.HexColor("#0F5288")
BOX_FILL_1 = colors.HexColor("#EBF4FA")
BOX_FILL_2 = colors.HexColor("#EEF2FF")
BOX_FILL_3 = colors.HexColor("#ECFDF5")


class NumberedCanvasMixin:
    pass


def draw_page_chrome(canvas, doc):
    canvas.saveState()
    page_num = canvas.getPageNumber()
    width, height = A4

    if page_num > 1:
        canvas.setStrokeColor(BORDER)
        canvas.setLineWidth(0.6)
        canvas.line(2.0 * cm, height - 1.55 * cm, width - 2.0 * cm, height - 1.55 * cm)
        canvas.setFont("Helvetica", 8.5)
        canvas.setFillColor(MUTED)
        canvas.drawString(2.0 * cm, height - 1.35 * cm, "CamVision Studio - Informe Técnico de Machine Learning")
        canvas.drawRightString(width - 2.0 * cm, height - 1.35 * cm, "Visión por Computadora y Transfer Learning")

    # Pie de página
    canvas.setStrokeColor(BORDER)
    canvas.setLineWidth(0.6)
    canvas.line(2.0 * cm, 1.55 * cm, width - 2.0 * cm, 1.55 * cm)
    canvas.setFont("Helvetica", 8.5)
    canvas.setFillColor(MUTED)
    canvas.drawString(2.0 * cm, 1.1 * cm, "Proyecto del Curso de Machine Learning")
    canvas.drawRightString(width - 2.0 * cm, 1.1 * cm, f"Página {page_num}")
    canvas.restoreState()


def build_pipeline_diagram():
    """Diagrama vectorial limpio del flujo de Transfer Learning e inferencia."""
    d = Drawing(470, 148)

    def box(x, y, w, h, title, sub1, sub2, fill, stroke):
        d.add(Rect(x, y, w, h, rx=5, ry=5, fillColor=fill, strokeColor=stroke, strokeWidth=1.0))
        d.add(String(x + w / 2, y + h - 14, title, textAnchor="middle", fontName="Helvetica-Bold", fontSize=8, fillColor=NAVY))
        d.add(String(x + w / 2, y + h - 26, sub1, textAnchor="middle", fontName="Helvetica", fontSize=7, fillColor=TEXT))
        if sub2:
            d.add(String(x + w / 2, y + h - 37, sub2, textAnchor="middle", fontName="Helvetica", fontSize=6.8, fillColor=MUTED))

    def arrow_right(x1, y, x2):
        d.add(Line(x1, y, x2 - 4, y, strokeColor=SLATE, strokeWidth=1.0))
        d.add(Polygon([x2, y, x2 - 5, y + 3, x2 - 5, y - 3], fillColor=SLATE, strokeColor=SLATE))

    def arrow_left(x1, y, x2):
        d.add(Line(x1, y, x2 + 4, y, strokeColor=SLATE, strokeWidth=1.0))
        d.add(Polygon([x2, y, x2 + 5, y + 3, x2 + 5, y - 3], fillColor=SLATE, strokeColor=SLATE))

    def arrow_down(x, y1, y2):
        d.add(Line(x, y1, x, y2 + 4, strokeColor=SLATE, strokeWidth=1.0))
        d.add(Polygon([x, y2, x - 3, y2 + 5, x + 3, y2 + 5], fillColor=SLATE, strokeColor=SLATE))

    # Fila superior (izq -> der): Extracción de características
    y_top = 86
    h = 48
    box(4, y_top, 102, h, "1. Entrada Visual", "Cámara (getUserMedia)", "o imagen cargada", BOX_FILL_1, ACCENT_BLUE)
    arrow_right(106, y_top + h / 2, 122)

    box(122, y_top, 102, h, "2. Preprocesado", "Resize 224x224 RGB", "Normalización [0, 1]", BOX_FILL_1, ACCENT_BLUE)
    arrow_right(224, y_top + h / 2, 240)

    box(240, y_top, 110, h, "3. MobileNet v2", "Pesos congelados", "Capa AvgPool (1280)", BOX_FILL_2, NAVY)
    arrow_right(350, y_top + h / 2, 366)

    box(366, y_top, 100, h, "4. Embedding L2", "Vector v / ||v||_2", "1280 características", BOX_FILL_2, NAVY)

    # Conector hacia fila inferior
    arrow_down(416, y_top, 64)

    # Fila inferior (der -> izq): Clasificación y ejecución
    y_bot = 14
    box(340, y_bot, 126, h, "5. Cabezal Entrenable", "Dense(128, ReLU)+Drop", "Dense(K, Softmax)", BOX_FILL_3, colors.HexColor("#15803D"))
    arrow_left(340, y_bot + h / 2, 322)

    box(188, y_bot, 134, h, "6. Postprocesado", "Suavizado EMA + umbral", "Filtro anti-rebotes (ms)", BOX_FILL_3, colors.HexColor("#15803D"))
    arrow_left(188, y_bot + h / 2, 170)

    box(4, y_bot, 166, h, "7. Salida e Interacción", "HUD de confianza en móvil", "Comandos y bloques visuales", LIGHT_BG, SLATE)

    return d


def make_table(data, col_widths, cell_style, header_style):
    wrapped = []
    for r_idx, row in enumerate(data):
        st = header_style if r_idx == 0 else cell_style
        wrapped_row = [
            cell if isinstance(cell, Paragraph) else Paragraph(str(cell), st)
            for cell in row
        ]
        wrapped.append(wrapped_row)

    tbl = Table(wrapped, colWidths=col_widths, repeatRows=1)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("ALIGN", (0, 0), (-1, 0), "LEFT"),
                ("TOPPADDING", (0, 0), (-1, 0), 6),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 6.5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6.5),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 1), (-1, -1), 4.5),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 4.5),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, ALT_ROW]),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
            ]
        )
    )
    return tbl


def generate_pdf():
    doc = SimpleDocTemplate(
        str(OUTPUT_PDF),
        pagesize=A4,
        leftMargin=1.9 * cm,
        rightMargin=1.9 * cm,
        topMargin=1.95 * cm,
        bottomMargin=1.95 * cm,
        title="CamVision Studio - Documentación Técnica del Proyecto de Machine Learning",
        author="Proyecto CamVision Studio",
    )

    base = getSampleStyleSheet()
    styles = {
        "kicker": ParagraphStyle(
            "kicker",
            parent=base["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8.5,
            textColor=ACCENT_BLUE,
            spaceAfter=3,
        ),
        "title": ParagraphStyle(
            "title",
            parent=base["Title"],
            fontName="Helvetica-Bold",
            fontSize=18.5,
            leading=22,
            textColor=NAVY,
            alignment=TA_LEFT,
            spaceAfter=5,
        ),
        "subtitle": ParagraphStyle(
            "subtitle",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=10,
            leading=13.5,
            textColor=SLATE,
            spaceAfter=9,
        ),
        "h1": ParagraphStyle(
            "h1",
            parent=base["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=12.2,
            leading=15.5,
            textColor=NAVY,
            spaceBefore=11,
            spaceAfter=4.5,
        ),
        "h2": ParagraphStyle(
            "h2",
            parent=base["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=13,
            textColor=ACCENT_BLUE,
            spaceBefore=7,
            spaceAfter=3,
        ),
        "body": ParagraphStyle(
            "body",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=9.2,
            leading=13.2,
            textColor=TEXT,
            alignment=TA_JUSTIFY,
            spaceAfter=5,
        ),
        "cell": ParagraphStyle(
            "cell",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=8.1,
            leading=10.8,
            textColor=TEXT,
        ),
        "cell_header": ParagraphStyle(
            "cell_header",
            parent=base["Normal"],
            fontName="Helvetica-Bold",
            fontSize=8.3,
            leading=10.8,
            textColor=colors.white,
        ),
        "code": ParagraphStyle(
            "code",
            parent=base["Code"],
            fontName="Courier",
            fontSize=8.1,
            leading=11,
            textColor=NAVY,
            backColor=LIGHT_BG,
            borderColor=BORDER,
            borderWidth=0.6,
            borderPadding=6,
            spaceBefore=2,
            spaceAfter=6,
        ),
        "caption": ParagraphStyle(
            "caption",
            parent=base["Normal"],
            fontName="Helvetica-Oblique",
            fontSize=8.1,
            leading=10.5,
            textColor=MUTED,
            alignment=TA_CENTER,
            spaceBefore=3,
            spaceAfter=7,
        ),
        "note": ParagraphStyle(
            "note",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=8.5,
            leading=12.2,
            textColor=TEXT,
            backColor=BOX_FILL_1,
            borderColor=ACCENT_BLUE,
            borderWidth=0.7,
            borderPadding=7,
            spaceBefore=3,
            spaceAfter=7,
        ),
    }

    def tbl(rows, widths):
        return make_table(rows, widths, styles["cell"], styles["cell_header"])

    def p(text, style="body"):
        return Paragraph(text, styles[style])

    def bullets(items):
        return ListFlowable(
            [ListItem(Paragraph(it, styles["body"]), leftIndent=12) for it in items],
            bulletType="bullet",
            bulletFontName="Helvetica",
            bulletFontSize=8,
            leftIndent=14,
            spaceAfter=6,
        )

    story = []

    # --- ENCABEZADO DEL INFORME ---
    story.append(p("CURSO DE MACHINE LEARNING  |  DOCUMENTACIÓN TÉCNICA DEL PROYECTO", "kicker"))
    story.append(p("CamVision Studio: Clasificación Visual con Transfer Learning y Programación por Cámara", "title"))
    story.append(
        p(
            "Descripción de la arquitectura del modelo de visión por computadora, las librerías empleadas, "
            "el proceso de entrenamiento en el navegador y el flujo de detección en tiempo real en dispositivos móviles.",
            "subtitle",
        )
    )
    story.append(HRFlowable(width="100%", thickness=1.2, color=NAVY, spaceAfter=10))

    # --- 1. RESUMEN Y ENFOQUE DEL PROYECTO ---
    story.append(p("1. Resumen del proyecto y enfoque general", "h1"))
    story.append(
        p(
            "CamVision Studio es una aplicación web diseñada para capturar ejemplos visuales desde la cámara "
            "de una computadora o un teléfono celular, entrenar un clasificador de imágenes personalizado "
            "mediante redes neuronales profundas y utilizar las predicciones en vivo para controlar secuencias "
            "de comandos visuales. Todo el procesamiento de visión por computadora se ejecuta directamente en el "
            "navegador del usuario, sin enviar imágenes ni video a un servidor externo."
        )
    )
    story.append(
        p(
            "Se eligió una arquitectura de ejecución en cliente por tres motivos prácticos: reducir la latencia "
            "durante la inferencia en tiempo real desde el celular, evitar depender de un servidor con GPU "
            "dedicada para el entrenamiento y mantener las capturas de cámara en el propio dispositivo."
        )
    )

    # --- 2. LIBRERÍAS Y TECNOLOGÍAS ---
    story.append(p("2. Librerías, APIs y herramientas utilizadas", "h1"))
    story.append(
        p(
            "El proyecto se organizó en módulos independientes de JavaScript (ES Modules) para separar la "
            "gestión de cámara, el motor de aprendizaje automático, la interfaz de entrenamiento, la vista "
            "de detección y el entorno de programación visual. La Tabla 1 detalla qué librería o API resuelve "
            "cada componente del sistema."
        )
    )

    lib_rows = [
        ["Librería / API", "Función específica en el proyecto", "Archivo principal"],
        [
            Paragraph("<b>TensorFlow.js</b><br/>(@tensorflow/tfjs v4.22.0)", styles["cell"]),
            Paragraph(
                "Motor de cálculo tensorial en el navegador. Carga la red preentrenada, construye el "
                "clasificador secuencial (Dense, Dropout, Softmax), ejecuta la retropropagación con Adam "
                "y libera memoria gráfica mediante <i>tf.tidy()</i> y <i>.dispose()</i>.",
                styles["cell"],
            ),
            Paragraph("src/js/ml/<br/>visionEngine.js", styles["cell"]),
        ],
        [
            Paragraph("<b>MobileNet v2</b><br/>(SavedModel en GCS)", styles["cell"]),
            Paragraph(
                "Red convolucional preentrenada en ImageNet usada como extractor de características. "
                "Transforma cada imagen de 224x224 en un vector denso de 1280 valores. Incluye respaldo "
                "con MobileNet v1 (alpha 0.25) y una CNN local si falla la red.",
                styles["cell"],
            ),
            Paragraph("src/js/ml/<br/>visionEngine.js", styles["cell"]),
        ],
        [
            Paragraph("<b>MediaDevices API</b><br/>(getUserMedia)", styles["cell"]),
            Paragraph(
                "Acceso nativo a la cámara frontal y trasera del teléfono (<i>facingMode</i>), listado "
                "de cámaras disponibles (<i>enumerateDevices</i>), carga alternativa de fotos locales "
                "y generación de una cámara virtual de pruebas en Canvas.",
                styles["cell"],
            ),
            Paragraph("src/js/camera/<br/>cameraManager.js", styles["cell"]),
        ],
        [
            Paragraph("<b>IndexedDB + tf.io</b><br/>y localStorage", styles["cell"]),
            Paragraph(
                "Guardado automático del modelo entrenado en el navegador (<i>indexeddb://</i>) para "
                "recuperarlo al recargar. Exportación e importación en un archivo <i>.json</i> con "
                "topología, pesos en Base64, clases y bloques.",
                styles["cell"],
            ),
            Paragraph("visionEngine.js<br/>y main.js", styles["cell"]),
        ],
        [
            Paragraph("<b>HTML5 Canvas 2D</b><br/>y Web Audio / Speech", styles["cell"]),
            Paragraph(
                "Renderizado de la gráfica de pérdida y precisión por época, dibujo del escenario "
                "interactivo 7x7 del robot y señales sonoras o lectura por voz al detectar clases.",
                styles["cell"],
            ),
            Paragraph("utils/chart.js,<br/>audio.js, programView.js", styles["cell"]),
        ],
        [
            Paragraph("<b>Python http.server</b><br/>+ <b>Pinggy</b> (TLS 443)", styles["cell"]),
            Paragraph(
                "Servidor local estático para desarrollo y túnel HTTPS público sobre el puerto 443 "
                "(con respaldo de <i>pycloudflared</i>) para abrir la app desde el celular con HTTPS "
                "válido. También se incluyen configs para Vercel, Netlify, Render y Docker.",
                styles["cell"],
            ),
            Paragraph("scripts/dev_server.py<br/>y archivos deploy", styles["cell"]),
        ],
    ]
    story.append(KeepTogether([tbl(lib_rows, [3.8 * cm, 9.9 * cm, 3.5 * cm]), p("Tabla 1. Librerías, APIs del navegador y herramientas utilizadas por subsistema.", "caption")]))

    # --- 3. ARQUITECTURA DEL MODELO ---
    story.append(p("3. Arquitectura del modelo: Transfer Learning con MobileNet v2", "h1"))
    story.append(
        p(
            "Entrenar una red neuronal convolucional completa desde cero requiere miles de imágenes por clase "
            "y un costo computacional alto para un teléfono móvil. Para resolver esto se aplica "
            "<b>Transfer Learning</b> (aprendizaje por transferencia): se reutiliza una red convolucional "
            "ya entrenada sobre el conjunto ImageNet (MobileNet v2) con sus pesos congelados como extractor "
            "de rasgos visuales, y únicamente se entrena un clasificador pequeño en la parte final."
        )
    )
    story.append(KeepTogether([build_pipeline_diagram(), p("Figura 1. Flujo completo desde la captura de video hasta la ejecución de acciones.", "caption")]))

    story.append(p("3.1 Extracción de características (Backbone)", "h2"))
    story.append(
        p(
            "Cada cuadro proveniente de la cámara se convierte a tensor RGB con <i>tf.browser.fromPixels()</i>, "
            "se redimensiona mediante interpolación bilineal a <b>224 x 224 x 3</b> y se normaliza al rango "
            "<b>[0, 1]</b> dividiendo entre 255.0 (rango esperado por el SavedModel de MobileNet v2). "
            "En lugar de tomar las 1000 clases originales de ImageNet, el modelo se ejecuta hasta el nodo "
            "interno <i>module_apply_default/MobilenetV2/Logits/AvgPool</i>, obteniendo un vector de "
            "características (<i>embedding</i>) de <b>1280 dimensiones</b> que resume formas, bordes, colores y texturas."
        )
    )
    story.append(
        p(
            "Antes de pasar este vector al clasificador se aplica una <b>normalización L2</b> "
            "(<i>v_norm = v / ||v||_2</i>). Esto proyecta todos los vectores sobre la esfera unitaria, "
            "haciendo que el entrenamiento converja de forma más estable ante variaciones leves de brillo o "
            "exposición automática de la cámara del celular."
        )
    )

    story.append(p("3.2 Cabezal clasificador entrenable", "h2"))
    story.append(
        p(
            "Sobre los embeddings de 1280 dimensiones se construye una red neuronal multicapa con "
            "<i>tf.sequential()</i>. La Tabla 2 resume la estructura de las capas activas del modelo."
        )
    )

    arch_rows = [
        ["Etapa / Capa", "Dimensión de salida", "Configuración", "Rol en entrenamiento"],
        ["Entrada + Resize", "1 x 224 x 224 x 3", "Bilineal, rango [0, 1]", "Preprocesamiento fijo"],
        ["MobileNet v2 (AvgPool)", "1 x 1280", "Convoluciones separables", "Congelada (sin actualizar)"],
        ["Normalización L2", "1 x 1280", "v / sqrt(sum(v_i^2))", "Transformación fija"],
        ["Dense (oculta)", "1 x 128", "ReLU, GlorotUniform", "Entrenable (~164k params)"],
        ["Dropout", "1 x 128", "Tasa de apagado = 0.20", "Regularización (solo train)"],
        ["Dense (salida)", "1 x K clases", "Softmax, GlorotUniform", "Entrenable (probabilidades)"],
    ]
    story.append(KeepTogether([tbl(arch_rows, [3.9 * cm, 3.3 * cm, 4.9 * cm, 5.1 * cm]), p("Tabla 2. Capas del pipeline de visión por computadora y estado de los parámetros.", "caption")]))

    story.append(p("3.3 Carga resiliente en dispositivos móviles", "h2"))
    story.append(
        p(
            "Inicialmente la librería estándar <i>@tensorflow-models/mobilenet</i> apuntaba a enlaces "
            "antiguos de <i>tfhub.dev</i> que presentaban errores 404 y bloqueos CORS en navegadores móviles. "
            "Por ello se implementó una carga directa desde Google Cloud Storage (con encabezados CORS "
            "abiertos y solo 4 archivos de pesos) junto con un esquema de respaldo en tres niveles:"
        )
    )
    fallback_rows = [
        ["Nivel", "Modelo base", "Embedding", "Cuándo se utiliza"],
        ["1 (Principal)", "MobileNet v2 1.0 (GCS directo)", "1280 dims", "Por defecto; mejor precisión visual y 4 fragmentos."],
        ["2 (Ligero)", "MobileNet v1 0.25 (GCS directo)", "256 dims", "Si el nivel 1 agota el tiempo de espera (~1.9 MB)."],
        ["3 (Local)", "CNN local de 2 bloques Conv+Pool", "Vector plano", "Si la red bloquea Google Cloud Storage; carga sin internet."],
    ]
    story.append(KeepTogether([tbl(fallback_rows, [2.5 * cm, 5.1 * cm, 2.4 * cm, 7.2 * cm]), p("Tabla 3. Niveles de respaldo implementados en visionEngine.js para garantizar disponibilidad.", "caption")]))

    # --- 4. CÓMO SE ENTRENA EL MODELO ---
    story.append(p("4. Proceso de entrenamiento paso a paso", "h1"))
    story.append(
        p(
            "El entrenamiento sigue un flujo supervisado interactivo en el que el propio usuario crea el "
            "conjunto de datos desde la pestaña <b>Entrenar</b>:"
        )
    )
    story.append(
        bullets(
            [
                "<b>Definición de clases:</b> se crean 2 o más etiquetas personalizadas (por ejemplo, gestos, "
                "objetos o tarjetas de colores). Es recomendable incluir una clase <i>Fondo / Neutro</i> sin "
                "ningún gesto para reducir falsos positivos durante el uso continuo.",
                "<b>Captura de muestras en ráfaga o subida de fotos:</b> al mantener presionado el botón de "
                "captura (cada ~125 ms) o al subir imágenes desde la galería, cada cuadro pasa inmediatamente "
                "por MobileNet v2. En memoria únicamente se almacena el <i>embedding</i> normalizado "
                "(<i>Float32Array</i> de 1280 valores, ~5 KB por muestra) y una miniatura JPEG de 72x72 para "
                "la vista previa. Con esto se evita saturar la memoria RAM del teléfono aunque se capturen "
                "decenas de muestras.",
                "<b>Preparación del dataset:</b> al pulsar <i>Entrenar Modelo</i>, se filtran las muestras "
                "válidas, se barajan aleatoriamente con el algoritmo <i>Fisher-Yates</i> para evitar sesgos de "
                "orden y se arman dos tensores: la matriz de entrada <b>X</b> de forma <i>[N, 1280]</i> y las "
                "etiquetas <b>Y</b> codificadas en formato <i>one-hot</i> de forma <i>[N, K]</i>.",
                "<b>Optimización iterativa:</b> se compila el cabezal con la función de pérdida "
                "<b>categoricalCrossentropy</b> (entropía cruzada categórica) y el optimizador <b>Adam</b>. "
                "El método <i>model.fit()</i> recorre el conjunto durante el número de épocas configurado, "
                "actualizando los pesos del clasificador y reportando en cada época (callback <i>onEpochEnd</i>) "
                "la pérdida y la precisión en la gráfica de aprendizaje.",
                "<b>Liberación y persistencia:</b> al finalizar el bloque <i>try/finally</i>, los tensores "
                "temporales <i>X</i> e <i>Y</i> se eliminan explícitamente con <i>.dispose()</i> y el modelo "
                "entrenado se guarda automáticamente en <b>IndexedDB</b> junto con los nombres de las clases "
                "y la configuración del módulo de programación.",
            ]
        )
    )

    hp_rows = [
        ["Hiperparámetro", "Valor / Rango", "Criterio técnico"],
        ["Épocas (epochs)", "5 a 60 (por defecto 20)", "Suficiente para converger en 2 a 5 segundos sobre embeddings L2."],
        ["Tasa de aprendizaje (lr)", "0.0005 / 0.001 / 0.003", "0.001 logra convergencia rápida sin oscilar la pérdida."],
        ["Optimizador", "Adam (b1=0.9, b2=0.999, eps=1e-4)", "Convergencia adaptativa; epsilon=1e-4 evita división por cero en móvil."],
        ["Tamaño de lote (batchSize)", "Adaptativo: min(16, N/2)", "Se ajusta automáticamente cuando el usuario captura pocas muestras."],
        ["Función de pérdida", "Categorical Cross-Entropy", "Estándar para clasificación multiclase mutuamente excluyente."],
        ["Dropout", "20% (rate = 0.20)", "Mitiga sobreajuste cuando se entrenan 10 a 30 fotos por clase."],
    ]
    story.append(KeepTogether([tbl(hp_rows, [4.0 * cm, 4.8 * cm, 8.4 * cm]), p("Tabla 4. Hiperparámetros configurados en el entrenamiento del cabezal neuronal.", "caption")]))

    story.append(
        p(
            "<b>Nota técnica sobre estabilidad numérica en celulares (corrección de NaN):</b> durante las "
            "pruebas en dispositivos móviles se detectó que algunas GPUs móviles ejecutan WebGL con texturas "
            "de media precisión (<i>float16</i>). En ese formato, el valor por defecto <i>epsilon = 1e-7</i> de "
            "Adam se redondea a 0, provocando divisiones por cero y pesos <i>NaN</i> (confianza <i>NaN%</i>). "
            "Para evitarlo, el motor desactiva texturas <i>float16</i> forzadas, verifica el soporte "
            "<i>WEBGL_RENDER_FLOAT32_CAPABLE</i> al iniciar, eleva <i>epsilon</i> a <i>1e-4</i>, valida "
            "que cada época produzca valores finitos y cambia automáticamente al backend <b>CPU float32</b> "
            "si la GPU móvil presenta inestabilidad.",
            "note",
        )
    )

    # --- 5. DETECCIÓN EN TIEMPO REAL Y PROGRAMACIÓN ---
    story.append(p("5. Flujo de detección en tiempo real y programación con cámara", "h1"))

    story.append(p("5.1 Bucle de inferencia y estabilización de predicciones", "h2"))
    story.append(
        p(
            "En las pestañas <b>Detectar</b> y <b>Programar</b> se ejecuta un ciclo continuo con "
            "<i>requestAnimationFrame</i> regulado a ~15-20 cuadros por segundo (pausa de 55 ms entre "
            "inferencias) para equilibrar respuesta visual y consumo de batería en el teléfono. En cada "
            "iteración se extrae el embedding normalizado del video actual, se evalúa el clasificador "
            "Softmax y se obtiene el vector de probabilidades instantáneo <b>p_hat</b>."
        )
    )
    story.append(
        p(
            "Para evitar que el ruido de un solo cuadro cambie bruscamente la clase detectada, se aplica "
            "un filtro de <b>Media Móvil Exponencial (EMA)</b> configurable por el usuario:"
        )
    )
    story.append(p("p_suavizado(t) = alpha * p_suavizado(t - 1) + (1 - alpha) * p_instantaneo(t)", "code"))
    story.append(
        p(
            "donde <i>alpha</i> (por defecto 0.35, ajustable entre 0 y 0.80) controla cuánto peso se conserva "
            "de los cuadros previos. Luego se selecciona la clase con mayor probabilidad y se compara contra "
            "el <b>umbral mínimo de confianza</b> (por defecto 75%). Si la confianza no supera ese umbral, "
            "la interfaz muestra el estado de <i>Baja confianza</i> y bloquea el disparo de acciones."
        )
    )

    story.append(p("5.2 Módulo Programar con la Cámara", "h2"))
    story.append(
        p(
            "Las clases aprendidas por la red neuronal se conectan directamente a un intérprete visual de "
            "comandos que controla un agente 2D sobre una cuadrícula de 7x7 con registro en consola:"
        )
    )
    story.append(
        bullets(
            [
                "<b>Mapeo Clase -> Comando:</b> cada clase entrenada puede asignarse a una instrucción "
                "(<i>Avanzar</i>, <i>Retroceder</i>, <i>Girar Izquierda/Derecha</i>, <i>Imprimir mensaje</i>, "
                "<i>Cambiar estado</i>, <i>Sumar contador</i>, <i>Emitir sonido</i> o <i>Sin acción</i>).",
                "<b>Confirmación anti-rebotes (hold time):</b> para evitar ejecuciones accidentales al pasar "
                "la mano frente al lente, el gesto debe mantenerse por encima del umbral durante un tiempo "
                "continuo configurable (250 ms a 1500 ms, por defecto 600 ms), visible en una barra de progreso.",
                "<b>Tres modos de operación:</b> (1) <i>Control en Vivo</i>, que ejecuta el comando apenas se "
                "confirma el gesto; (2) <i>Grabar Bloques con Cámara</i>, que añade cada gesto confirmado como "
                "un bloque dentro de una secuencia de programa; y (3) <i>Ejecución de Secuencia</i> (completa, "
                "paso a paso o en bucle) con estructuras de control como <i>Repetir N veces</i>, "
                "<i>Esperar Clase</i> (pausa hasta que la cámara detecte una clase específica) y condicionales "
                "<i>Si Cámara = Clase</i>.",
            ]
        )
    )

    # --- 6. PERSISTENCIA Y DESPLIEGUE MÓVIL ---
    story.append(p("6. Persistencia del modelo y acceso desde celular (HTTPS)", "h1"))
    story.append(
        p(
            "Para no perder el entrenamiento al cerrar o recargar el navegador, el clasificador se almacena "
            "localmente en <b>IndexedDB</b> y sus metadatos (clases, métricas, mapeo y bloques) en "
            "<i>localStorage</i>. Adicionalmente, el módulo de exportación serializa la topología del modelo "
            "y los pesos binarios en Base64 dentro de un único archivo <i>.json</i> descargable, lo que "
            "permite entrenar un modelo en la computadora e importarlo después en el celular."
        )
    )
    story.append(
        p(
            "Dado que Chrome en Android y Safari en iOS exigen un contexto seguro (<b>HTTPS</b>) para "
            "habilitar <i>getUserMedia</i>, el proyecto incluye dos vías de publicación: un túnel HTTPS "
            "inmediato sobre TLS puerto 443 mediante <i>pinggy</i> integrado en <i>scripts/dev_server.py</i> "
            "para pruebas rápidas desde redes locales o universitarias, y archivos de despliegue estático "
            "listos para producción en Vercel, Netlify, Render y Docker con Nginx."
        )
    )

    doc.build(story, onFirstPage=draw_page_chrome, onLaterPages=draw_page_chrome)
    print(f"PDF generado correctamente en: {OUTPUT_PDF}")


if __name__ == "__main__":
    generate_pdf()
