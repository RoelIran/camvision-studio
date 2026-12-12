# UCV mobile redesign — Detección de peatones

Implement design direction 02 ("Tarjetas con presets", `design/mobile-redesign/02-tarjetas-con-presets.html`) plus the UCV preload screen (`04-precarga-ucv.html`) in the real app, keeping every existing feature.
Palette and contrast rules: `design/ucv-brand.md`.

## Specs

- S1 — Navigation (already done in the working tree): only two visible tabs, "Detectar" (person/pedestrian counting with YOLO11n, landing page) and "Entrenar"; Clasificar, Programar and Modelo stay hidden but kept in code.
- S2 — Light UCV theme: page background `#ededed` ("en fondo esta oscuro deberia un color claro por ejemplo: #ededed"), white cards, text `#243659`/`#4d628a`, accent `#002b9d`, primary button `#E30512` with white text. Every text meets WCAG AA 4.5:1. Camera placeholder is light (`#e3e9f2`), not dark ("el fondo oscuro dentro de la camara no se ve bien").
- S3 — Icons: emojis in the visible UI are replaced by line icons ("Cambiar los emojis por íconos de línea").
- S4 — Names and copy: app name "Sistema inteligente basado en YOLO para la detección y el conteo automatizado de peatones en Lima Metropolitana, 2026"; visible short name "Detección de peatones"; home-screen short name "Detección UCV". Visible copy uses "peatones" instead of "personas" ("cambiar todo lo que sea personas a peatones"), with correct gender agreement.
- S5 — Detectar layout per artboard 02: metrics first (Peatones distintos, Ahora, Máx. a la vez), camera card with three large source buttons (Cámara / Video / Foto), "Modo de detección" with three presets (Rápido / Equilibrado / Preciso) and the existing six settings under "Ajustes avanzados", history card with chart, Reiniciar and Descargar CSV. All current counting behavior is preserved.
- S6 — Entrenar layout per artboard 02: steps indicator (Clases / Capturar / Entrenar), camera card, class rows with sample count and hold-to-capture button, add class, train button with an explicit reason when disabled. Existing features stay reachable: +1, upload, rename, clear, delete, epochs, learning rate, quick demo, reset.
- S7 — Preload screen with the official UCV emblem ("incorpora el logo en la apps, como precarga se veria bien"): shows the real loading progress of the AI engine and YOLO11n, hides when the detector is ready, and on failure shows what failed with "Reintentar" and "Continuar a Entrenar".

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1 + design artboards | inline | — |
| T2 | S2 | inline | — |
| T3 | S3, S4 | inline | — |
| T4 | S5 | inline | — |
| T5 | S6 | inline | — |
| T6 | S7 | inline | — |
| T7 | README / docs, final browser check | inline | — |

## Log

- L1 (user, original request for this feature): "necesito mejorar el diseño visualmente y  que sea facil de usar en la version mobil"
- L2 (user): "como es trabajo para la universidad puedes cambiar los colores a colores corporativo de la pagina web de la universidad cesar vallejo" → source https://www.ucv.edu.pe/programas/pregrados
- L3 (user): "y tambien incorpora el logo en la apps, como precarga se veria bien"
- L4 (user): "en fondo esta oscuro deberia un color claro por ejemplo: #ededed"
- L5 (user): icons → "Cambiar los emojis por íconos de línea"
- L6 (user): rename to "Sistema inteligente basado en YOLO para la detección y el conteo automatizado de peatones en Lima Metropolitana, 2026"; short name "Detección de personas"; then "cambiar todo lo que sea personas a peatones".
- L7 (user): "el fondo oscuro dentro de la camara no se ve bien, propon otro color" → light scene `#e3e9f2`.
- L8 (user): chose direction 02 as least effort; approved "Sí, implementar la 02".
- L9 (routing): subagents unavailable in this session ("Session Git identity changed; cannot register a worktree") because the repo was `git init`-ed mid-session; all tasks run inline.
