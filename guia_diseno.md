# Guia de Diseno Visual v6 — D'mente Estudio

Sistema visual oficial de la landing v6 ("cruda y vibrante") definida en `front/src/app/v6.css` y `front/src/app/layout.tsx`.

## 1. Paleta de Colores (`:root` en `front/src/app/v6.css`)

| Token CSS | Valor Hex | Uso |
|-----------|-----------|-----|
| `--bg` / `--black` | `#0b0709` | Campo oscuro principal, bloques de texto de alto contraste y etiquetas de navegacion. |
| `--mag` | `#ff2d95` | Campo magenta de corte, botones primarios (`.d-btn`), resaltado tipografico (`VOLUMEN`) y pie de pagina (`.d-foot`). |
| `--mag-deep` | `#b80f62` | Campo magenta profundo de contraste en el corte diagonal de portada (`.d-hero::before`). |
| `--bone` | `#efe7e1` | Campo claro hueso en banda intermedia de la pagina. |
| `--ink` | `#f7f0f0` | Tinta clara principal sobre fondo oscuro. |
| `--muted` | `#d3c6cb` | Tinta secundaria sobre fondo oscuro. |

Principios de campo y borde:
- Tres campos planos (`#0b0709`, `#ff2d95`, `#efe7e1`) que cambian por corte directo sin gradientes suaves ni glassmorphism.
- Filetes solidos de `3px` para divisores y bordes de componentes (`.d-foot__cols`, drawer movil, botones).
- Cero emojis en UI, copy y documentacion; iconos exclusivamente vectoriales SVG limpios.

## 2. Tipografia (`front/src/app/layout.tsx`)

| Token CSS | Variable Next Font | Familia | Uso |
|-----------|--------------------|---------|-----|
| `--display` | `--font-anton` | `Anton`, `Impact`, `Arial Narrow`, `sans-serif` | Titulares monumentales (`.d-mega`), marca (`.d-nav__name`), botones (`.d-btn`) y encabezados en mayusculas apretadas. |
| `--text` | `--font-archivo` | `Archivo`, `system-ui`, `sans-serif` | Cuerpo de lectura (`clamp(1rem, 0.95rem + 0.22vw, 1.1875rem)`), fichas tecnicas, FAQ y enlaces. |

## 3. Movimiento y Lienzo Espacial

- **Ritmo (`--hit` / `--expo`)**: entradas directas de 200 a 350 ms (`cubic-bezier(0.2, 1.5, 0.35, 1)`) con respaldo completo en `@media (prefers-reduced-motion: reduce)`.
- **Lienzo WebGL (`front/src/gl/sala.ts`)**: capa fija `.d-gl` (`z-index: 1`) entre los campos de fondo (`z-index: -1`) y el contenido textual (`z-index: 2`).
- **Telon de entrada (`.d-curtain`)**: transicion por pasos discretos (`steps(5, jump-end)`) condicionada a `.mov` en la carga inicial.

## 4. Navegacion y Sellos del Ecosistema

- **Desktop (`>= 900px`)**: barra fija `.d-nav` con marca `.d-nav__name`, enlaces directos (`#sala`, `#estudio`, `#equipo`, `#reservar`) y boton fijo `.d-cta` (`Reservar`).
- **Movil (`<= 899px` y `<= 420px`)**: disparador SVG `.d-nav__toggle` + panel `#d-nav-drawer` (`NavMovil`), ajuste compacto de `.d-cta` y reduccion proporcional de `.d-mega` en `<= 420px` para holgura limpia sobre el campo magenta derecho.
- **Footer (`.d-foot`)**: campo `#ff2d95` con tinta `#0b0709`, marca `"Casa de Releven"` (`https://releven.cc`) acompanada de insignia SVG minimalista y credito `"Tecnologia URiT"` (`https://urit.services`).