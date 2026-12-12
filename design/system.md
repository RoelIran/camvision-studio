# CamVision Studio — Design System

Synced read-only from the project's CSS custom properties. Every value below is copied from the named source; nothing is invented.

## Colors

| Token | Value | Usage | Source |
| --- | --- | --- | --- |
| `--bg-base` | `#070b14` | Page background | `src/css/tokens.css` |
| `--bg-surface` | `#0f172a` | Base surface | `src/css/tokens.css` |
| `--bg-elevated` | `#162036` | Raised surface (inputs, chips) | `src/css/tokens.css` |
| `--bg-card` | `rgba(15, 23, 42, 0.88)` | Cards | `src/css/tokens.css` |
| `--bg-glass` | `rgba(15, 23, 42, 0.72)` | Translucent overlays (HUD, nav) | `src/css/tokens.css` |
| `--border-subtle` | `rgba(148, 163, 184, 0.16)` | Default borders and dividers | `src/css/tokens.css` |
| `--border-strong` | `rgba(148, 163, 184, 0.3)` | Emphasized borders | `src/css/tokens.css` |
| `--accent-primary` | `#38bdf8` | Primary accent, links, focus | `src/css/tokens.css` |
| `--accent-secondary` | `#818cf8` | Secondary accent | `src/css/tokens.css` |
| `--accent-gradient` | `linear-gradient(135deg, #0ea5e9 0%, #6366f1 55%, #a855f7 100%)` | Primary buttons, active tab | `src/css/tokens.css` |
| `--accent-glow` | `0 0 24px rgba(56, 189, 248, 0.25)` | Glow on primary/active elements | `src/css/tokens.css` |
| `--success` | `#22c55e` | Success state | `src/css/tokens.css` |
| `--success-bg` | `rgba(34, 197, 94, 0.14)` | Success background | `src/css/tokens.css` |
| `--warning` | `#f59e0b` | Warning state | `src/css/tokens.css` |
| `--warning-bg` | `rgba(245, 158, 11, 0.14)` | Warning background | `src/css/tokens.css` |
| `--danger` | `#ef4444` | Error / destructive | `src/css/tokens.css` |
| `--danger-bg` | `rgba(239, 68, 68, 0.14)` | Error background | `src/css/tokens.css` |
| `--info` | `#38bdf8` | Informational state | `src/css/tokens.css` |
| `--info-bg` | `rgba(56, 189, 248, 0.14)` | Informational background | `src/css/tokens.css` |
| `--text-primary` | `#f8fafc` | Main text | `src/css/tokens.css` |
| `--text-secondary` | `#cbd5e1` | Secondary text | `src/css/tokens.css` |
| `--text-muted` | `#94a3b8` | Labels, metadata | `src/css/tokens.css` |

## Typography

| Token | Value | Source |
| --- | --- | --- |
| `--font-sans` | `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif` | `src/css/tokens.css` |
| `--font-mono` | `'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, monospace` | `src/css/tokens.css` |

- Base body size `15px`, line-height `1.5` (`src/css/tokens.css`, `html, body`).
- Inter (400–800) and JetBrains Mono (500, 700) are loaded from Google Fonts in `index.html`; artboards use the same stacks and fall back to system fonts.

## Spacing

No spacing tokens are declared. Layout spacing is written inline in `src/css/layout.css` and `src/css/components.css`.

| Token | Value | Source |
| --- | --- | --- |
| `--header-height` | `60px` | `src/css/tokens.css` |
| `--bottom-nav-height` | `68px` | `src/css/tokens.css` |
| `--max-width` | `1320px` | `src/css/tokens.css` |

## Radius

| Token | Value | Source |
| --- | --- | --- |
| `--radius-sm` | `8px` | `src/css/tokens.css` |
| `--radius-md` | `12px` | `src/css/tokens.css` |
| `--radius-lg` | `18px` | `src/css/tokens.css` |
| `--radius-xl` | `24px` | `src/css/tokens.css` |
| `--radius-pill` | `9999px` | `src/css/tokens.css` |

## Shadows

| Token | Value | Source |
| --- | --- | --- |
| `--shadow-sm` | `0 2px 8px rgba(0, 0, 0, 0.25)` | `src/css/tokens.css` |
| `--shadow-md` | `0 8px 24px rgba(0, 0, 0, 0.35)` | `src/css/tokens.css` |
| `--shadow-lg` | `0 16px 40px rgba(0, 0, 0, 0.5)` | `src/css/tokens.css` |

## Motion

| Token | Value | Source |
| --- | --- | --- |
| `--ease` | `cubic-bezier(0.22, 1, 0.36, 1)` | `src/css/tokens.css` |

- Typical durations in components: `0.2s` (tabs, buttons; `src/css/layout.css` `.nav-tab`).
- No `prefers-reduced-motion` handling exists in the sources today.

## Components

Source: `src/css/layout.css`, `src/css/components.css`, `index.html`.

- **Pill** (`.pill ok|warn|info|err`): rounded status chip with a colored dot; status uses semantic colors.
- **Button** (`.btn`, `.btn-primary`, `.btn-success`, `.btn-danger`, `.btn-warning`, `.btn-sm`): primary uses `--accent-gradient`.
- **Card** (`.card`, `.card-header`, `.card-title`, `.card-subtitle`): `--bg-card` surface with `--border-subtle`.
- **Metric box** (`.metric-box`, `.metric-label`, `.metric-value`): label + large value.
- **Range slider** (`.range-slider`) and **select** (`.select`) with a `.field-label`.
- **Nav**: desktop pill tabs (`.nav-tab`, active = gradient) from 860px; mobile fixed bottom nav (`.bottom-nav-btn`) below.
- **Toast** (`.toast ok|warn|err|info`).
