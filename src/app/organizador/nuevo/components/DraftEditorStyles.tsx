// src/app/organizador/nuevo/components/DraftEditorStyles.tsx
//
// CSS del editor inyectado vía <style>. Dirección «Programa del club» (17-dic-2026,
// docs/design-decisions/2026-12-16-crear-torneo-diseno.md): las secciones no son tarjetas,
// son capítulos separados por un filete; el formulario se lee de corrido, como el programa
// impreso de un torneo. Un solo lugar para las 11 secciones (evita editar cada archivo).

/** Los campos de texto del editor (sin casillas, radios ni archivos). El foco y el error repiten esta cadena para ganarle. */
const CAMPO = 'input:not([type="checkbox"]):not([type="radio"]):not([type="file"])'

export function DraftEditorStyles() {
  const css = `
    /* Borde de los campos: --input-border (12 % de alfa) no llega al 3:1 que pide WCAG 1.4.11
       para el contorno de un control. Medido compositado: #878d96 da 3,34:1 sobre blanco y
       3,20:1 sobre --bg; en oscuro #6b7c93 da 4,02:1 sobre --bg-surface. */
    .draft-editor-page { --campo: #878d96; }
    [data-theme="dark"] .draft-editor-page { --campo: #6b7c93; }

    @media (min-width: 1024px) {
      .draft-editor-page {
        padding: 28px 24px 96px !important;
      }
    }

    /* Cada sección: un capítulo con filete arriba, sin caja ni sombra (DESIGN.md §13: una tarjeta
       solo si se toca o junta datos; acá cada sección es parte de un mismo formulario). */
    .draft-editor-form section {
      border-radius: 0 !important;
      background: transparent !important;
      border: none !important;
      border-top: 1px solid var(--border-md) !important;
      box-shadow: none !important;
      padding: 20px 0 8px !important;
    }
    /* El primer capítulo de un paso va pegado a la barra de pasos: sin filete (diseño v4, pantalla 3). En «Editar
       torneo» el paso va dentro de su panel de pestaña. */
    .draft-editor-form > section:first-child,
    .draft-editor-form > [role="tabpanel"] > section:first-child {
      border-top: none !important;
      padding-top: 4px !important;
    }
    .draft-editor-form section h2 {
      font-size: 18px !important;
      font-weight: 600 !important;
      letter-spacing: -0.01em;
      line-height: 1.3;
      color: var(--text) !important;
    }

    /* Campos y chips con un borde que se ve (3:1) y los controles nativos en el tono del tema:
       sin color-scheme, el ícono del calendario sale negro sobre el fondo oscuro. */
    .draft-editor-form ${CAMPO},
    .draft-editor-form select,
    .draft-editor-form textarea {
      border-color: var(--campo) !important;
      color-scheme: var(--color-scheme);
    }
    .draft-editor-form section button[aria-pressed="false"] {
      border-color: var(--campo) !important;
    }
    .draft-editor-form input,
    .draft-editor-form select,
    .draft-editor-form textarea {
      transition: border-color 160ms ease, box-shadow 160ms ease;
    }
    /* El foco repite la cadena de arriba (${CAMPO}): con solo \`input:focus\` perdía en especificidad y el campo
       enfocado seguía gris (revisión del PR 4). */
    .draft-editor-form ${CAMPO}:focus,
    .draft-editor-form select:focus,
    .draft-editor-form textarea:focus {
      border-color: var(--brand-on-bg) !important;
      box-shadow: 0 0 0 3px rgba(196, 153, 42, 0.15);
    }
    /* Un campo con error sigue rojo aunque tenga el foco: el error manda (una clase o atributo más que el foco). */
    .draft-editor-form [aria-invalid="true"],
    .draft-editor-form ${CAMPO}[aria-invalid="true"],
    .draft-editor-form select[aria-invalid="true"],
    .draft-editor-form textarea[aria-invalid="true"],
    .draft-editor-form ${CAMPO}[aria-invalid="true"]:focus,
    .draft-editor-form select[aria-invalid="true"]:focus,
    .draft-editor-form textarea[aria-invalid="true"]:focus {
      border-color: var(--error-border) !important;
    }
    .draft-editor-form [aria-invalid="true"]:focus,
    .draft-editor-form ${CAMPO}[aria-invalid="true"]:focus,
    .draft-editor-form select[aria-invalid="true"]:focus,
    .draft-editor-form textarea[aria-invalid="true"]:focus {
      box-shadow: 0 0 0 3px var(--error-bg);
    }
    /* Radios y casillas en el oro legible de la casa, no en el azul del navegador. */
    .draft-editor-form input[type="radio"],
    .draft-editor-form input[type="checkbox"] {
      accent-color: var(--brand-on-bg);
    }

    /* «Más opciones»: sin el triángulo del navegador; el chevron gira al abrir. */
    .mas-opciones-resumen::-webkit-details-marker { display: none; }
    .mas-opciones-chevron { transition: transform 160ms ease; }
    details[open] > .mas-opciones-resumen .mas-opciones-chevron { transform: rotate(180deg); }

    @media (prefers-reduced-motion: reduce) {
      .draft-editor-form input,
      .draft-editor-form select,
      .draft-editor-form textarea {
        transition: none;
      }
      .mas-opciones-chevron { transition: none; }
    }
  `
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}
