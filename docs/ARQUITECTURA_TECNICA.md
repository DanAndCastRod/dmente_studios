# Arquitectura Tecnica v6 — D'mente Estudio

Especificacion tecnica vigente de la landing v6 desplegada como sitio estatico en Cloudflare Pages (`https://dmente.releven.cc`).

## 1. Estructura de Modulos (`front/src/`)

```text
front/src/
├── app/
│   ├── layout.tsx          # RootLayout, metadata SEO/OG y fuentes Anton + Archivo
│   ├── page.tsx            # Estructura semantica de secciones, copy y footer de ecosistema
│   └── v6.css              # Tokens (:root), campos planos, grid y responsive breakpoints
├── components/
│   ├── motor.tsx           # Orquestacion client-side: GSAP + ScrollTrigger + Lenis + montaje WebGL
│   ├── nav-movil.tsx       # Menu movil accesible (#d-nav-drawer) con SVG limpio
│   ├── reserva.tsx         # Calculadora/demo local de reserva (sin llamadas externas)
│   └── ui/
│       └── number-ticker.tsx
├── gl/
│   └── sala.ts             # Lienzo WebGL unico (Three.js): fondo magenta, shaders de fotos y vumetro LED
└── lib/
    ├── contacto.ts         # Constantes de contacto, Instagram y enlaces Releven / URiT
    └── fotos.ts            # Inventario de assets y textos alternativos bajo front/public/sala/
```

## 2. Capas Principales

### A. Presentacion y Estilos (`front/src/app/layout.tsx`, `front/src/app/v6.css`, `front/src/app/page.tsx`)
- **Tipografia**: Next.js carga `Anton` (`--font-anton`, weight `400`) para titulares display y `Archivo` (`--font-archivo`, weights `400`, `600`, `700`) para lectura tecnica.
- **Campos planos y tokens**: `:root` define `--bg: #0b0709`, `--ink: #f7f0f0`, `--mag: #ff2d95`, `--mag-deep: #b80f62`, `--bone: #efe7e1`, `--black: #0b0709` y `--muted: #d3c6cb`.
- **Navegacion responsive**:
  - En desktop (`>= 900px`), `.d-nav__links` ofrece saltos directos a `#sala`, `#estudio`, `#equipo` y `#reservar`, junto al boton fijo `.d-cta`.
  - En tableta/movil (`<= 899px`), `NavMovil` (`front/src/components/nav-movil.tsx`) despliega el panel `#d-nav-drawer` desde `.d-nav__toggle` con cierre por tecla `Escape` o cambio de viewport, manteniendo el enlace `#reservar` siempre visible en `.d-cta`.
  - En pantallas compactas (`<= 420px`), `.d-mega` reduce su escala a `min(17.8vw, 19svh)` con `padding-right: 12px` para garantizar margen limpio sobre el campo magenta derecho.

### B. Motor de Movimiento (`front/src/components/motor.tsx`)
- Usa **GSAP** + **ScrollTrigger** y **Lenis** (`lerp: 0.14`, `wheelMultiplier: 1.05`) para desplazamiento suave hacia anclas `#sala`, `#estudio`, `#equipo`, `#reservar` (incluyendo los enlaces de `#d-nav-drawer`, siempre montados en el DOM).
- Respeta `prefers-reduced-motion: reduce`: si esta activo, agrega la clase `.gl-off` al documento y omite las animaciones e instancia WebGL.

### C. Lienzo WebGL (`front/src/gl/sala.ts`)
- **Three.js** monta un unico `<canvas>` fijo dentro de `.d-gl` (`z-index: 1`) entre el fondo (`z-index: -1`) y el texto (`z-index: 2`):
  1. Campo de portada con ruido procedural posterizado y lineas de barrido moduladas por velocidad de scroll y puntero.
  2. Redibujo de cada imagen `img[data-gl]` mediante `ShaderMaterial` (duotono magenta tramado, separacion RGB por velocidad de scroll y enfoque real bajo el cursor).
  3. Vumetro de barras LED (`InstancedMesh`) reactivo al scroll y al puntero.
- Gestiona `ACESFilmicToneMapping`, `SRGBColorSpace` y limpieza (`destroy`) de geometrias, materiales y texturas.

### D. Modulo `Reserva` (`front/src/components/reserva.tsx`)
- Selector interactivo local (fecha, hora y duracion en sala) pensado como maqueta funcional de UX sin llamadas a `api.releven.cc` ni a servicios de URiT.
- Informa que tarifas, disponibilidad final y confirmacion de bloque se validan directamente por Instagram con el estudio o mediante el portal de reservas habilitado para miembros, enlazando hacia la cuenta oficial configurada en `front/src/lib/contacto.ts`.

## 3. Ecosistema y Despliegue (Cloudflare Pages)

- **`front/next.config.ts`**:
  ```typescript
  const nextConfig: NextConfig = {
    output: 'export',
    images: {
      unoptimized: true,
    },
  };
  ```
- Generacion estatica en `front/out/` apta para despliegue directo en Cloudflare Pages (`dmente.releven.cc`).
- El footer en `front/src/app/page.tsx` mantiene la marca `"Casa de Releven"` (`https://releven.cc`) con insignia SVG minimalista y el credito `"Tecnologia URiT"` (`https://urit.services`).
