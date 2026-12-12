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
| T1 | S1 + design artboards | inline | 95a4a07, cc7e167 |
| T2 | S2 | inline | 9eb2c64 |
| T3 | S3, S4 | inline | 24b3f75 |
| T4 | S5 | inline | aed0ad1 |
| T5 | S6 | inline | eb85fc7 |
| T6 | S7 | inline | 4e4db8f |
| T7 | README / docs, final browser check | inline | (this commit) |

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
- L10 (evidence): verified in the in-app browser at 390×844 and 1280×800 — preload shows real YOLO11n progress and hides when ready; failure → Reintentar / Continuar a Entrenar; Detectar presets map to input size / video sampling (Equilibrado = previous defaults, manual change → "personalizado"); a real photo (Ultralytics bus.jpg) counts 3 pedestrians on WebGPU; Entrenar reason, steps, burst capture and quick demo (4 classes, 100 %) work; all visible text ≥ 4.5:1; no horizontal scroll; no JS errors (only ONNX Runtime EP warnings).
- L11 (not verified): CSV export after a video/camera run (only header strings and file name changed); real phone camera on a physical device.
- L12 (verification): independent gentle-ai-verify for "Risk: item 6" could not start in this session ("could not register launched worktree: Session Git identity changed; cannot register a worktree"). Independent proof is missing; run it from a new session opened at C:/laragon/www/yolo.
- L13 (user, with screenshot of the Detectar header block): "del diseño ocultar esta seccion que esta en el rectangulo de borde color rojo" → the Detectar page head ("Detectar peatones", subtitle and YOLO11n backend pill) is hidden with the `hidden` attribute; kept in the DOM because countView.js updates #countModelPill. Checked in the browser: display none, height 0, metrics are the first visible block.
- L14 (verification, gentle-ai-verify on 7920830 vs a380e50): S1, S2, S5, S6, S7 pass; S3 fail (emojis in the virtual-camera card bar, cameraManager.js VIRTUAL_CARDS); S4 minor ("Distintas (acumulado)" chart legend). Not verified: a19622a, real phone camera, PWA install.
- L15 (fix): virtual-camera cards use sprite line icons (arrow-up, turn-right, turn-left, octagon, stop); chart legend → "Distintos (acumulado)"; trainer toasts say "foto(s)". Checked in the browser: Entrenar + Cámara virtual shows the five line icons and no visible emoji anywhere.
- L16 (user): "si que aparezca un aviso" (detector load error in Detectar, since the page head with the status pill is hidden) → `#countModelError` banner with the error message and "Reintentar"; hidden while loading and once ready. Checked in the browser (stubbed load failure) at 1280×800 and 390×844: banner shows, retry hides it on recovery, no horizontal scroll, no JS errors.
- L17 (user): RoelIran merges PR #1; phone camera and PWA install are tested after the merge.
