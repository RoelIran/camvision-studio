# Paleta corporativa UCV (para el rediseño mobile)

Fuente: https://www.ucv.edu.pe/programas/pregrados, leída el 2026-12-12 con la página renderizada.
Los tres colores de marca salen de las variables CSS del sitio. El resto, de los colores calculados de su navegación, sus botones y sus fondos.

## Colores tomados del sitio

| Rol en el sitio | Valor | Origen | Uso en CamVision |
| --- | --- | --- | --- |
| Azul marino principal (`--c_pri`) | `#243659` | variable CSS | Superficies y tarjetas (`--bg-surface`, `--bg-card`) |
| Rojo institucional (`--c_secu`) | `#E30512` | variable CSS | Acción principal, pestaña activa (`--accent-gradient`) |
| Azul institucional (`--c_ter`) | `#002b9d` | variable CSS | Bloques destacados (contador principal, opción recomendada) |
| Azul de menús/pestañas activas | `#0b2d87` | color de fondo calculado | Fondo de la vista de cámara |
| Azul profundo (degradados) | `#001a66` | CSS del sitio | Fondo de la app (`--bg-base`), barra inferior |
| Rojo oscuro (botones) | `#b3000a` | color de fondo calculado | Reservado para el estado presionado del botón principal |
| Celeste | `#0dc2f2` | CSS del sitio | Acento y foco (`--accent-primary`) |
| Azul brillante | `#007fff` | CSS del sitio | Acento secundario |
| Gris de fondo | `#f8f8f8` | fondo del body | Fondo de presentación de las artboards |

## Tema elegido: claro

El usuario pidió fondo claro `#ededed` (2026-12-12).

| Token | Valor | Origen |
| --- | --- | --- |
| `--bg-base` | `#ededed` | Pedido del usuario |
| `--bg-surface` / `--bg-card` | `#ffffff` | Tarjetas blancas como en el sitio |
| `--bg-elevated` | `#f4f4f4` | Gris del sitio |
| `--text-primary` | `#243659` | `--c_pri` del sitio |
| `--text-secondary` | `#4d628a` | Texto secundario del sitio |
| `--accent-primary` (foco, acentos) | `#002b9d` | `--c_ter` del sitio |
| `--accent-gradient` (botón principal) | `#E30512` con texto blanco | `--c_secu` del sitio |
| `--success` / `--warning` / `--danger` | `#166534` / `#92400e` / `#b91c1c` | Derivados, para que el texto llegue a 4,5:1 sobre fondo claro |

La vista de cámara sigue oscura porque es el video. Los elementos que flotan encima (contador, chips) son de vidrio blanco.

## Colores derivados (no son del sitio)

- Bordes: `#243659` al 12 % y al 24 % de opacidad.
- Sombras de tarjeta: `0 10px 24px rgba(0,43,157,.08)`, tomadas de las tarjetas del sitio.
- Recuadros de detección de peatones sobre la escena clara: azul `#002b9d`, rojo `#E30512` y verde azulado `#0f766e` (derivado), con etiquetas en texto blanco.
- Estados semánticos (éxito, advertencia, error): se mantienen los de la app.

## Tipografía

El sitio usa Messina Sans, que es una fuente con licencia y no se puede incluir. Las artboards usan Arial o Helvetica como reemplazo.

## Contraste verificado (WCAG AA, texto normal ≥ 4,5:1)

Se midieron todos los textos de las 4 artboards con el navegador; el mínimo es 4,87:1.

- Blanco sobre `#E30512`: 4,9:1
- `#243659` sobre `#ededed`: 9,7:1
- `#4d628a` sobre `#ededed`: 5,2:1
