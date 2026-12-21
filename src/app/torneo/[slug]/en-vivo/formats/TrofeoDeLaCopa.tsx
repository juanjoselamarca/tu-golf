// El trofeo de la copa (diseño cerrado 10-dic): SVG dibujado a mano, dorado de marca con sombras, sin emoji. Los
// colores son tokens (`--trofeo*`, iguales en claro y oscuro): van en `style` porque los atributos de presentación
// del SVG no aceptan `var()`. Decorativo: quien lo usa dice el resultado en texto.

export function TrofeoDeLaCopa({ tam }: { tam: number }) {
  const oro = { fill: 'var(--trofeo)' }
  const sombra = { fill: 'var(--trofeo-sombra)' }
  const asa = { fill: 'none', stroke: 'var(--trofeo-sombra)', strokeWidth: 3, strokeLinecap: 'round' as const }
  return (
    <svg data-testid="trofeo-de-la-copa" width={tam} height={tam} viewBox="0 0 64 64" aria-hidden focusable="false" style={{ display: 'block', flex: 'none' }}>
      <path d="M18 13 H9 V19 C9 26 13 30 19 30" style={asa} />
      <path d="M46 13 H55 V19 C55 26 51 30 45 30" style={asa} />
      <path d="M17 7 H47 V22 C47 32 40 39 32 39 C24 39 17 32 17 22 Z" style={oro} />
      <path d="M22 11 V22 C22 28 25 32 29 34" style={{ fill: 'none', stroke: 'var(--trofeo-brillo)', strokeWidth: 2.5, strokeLinecap: 'round' }} />
      <path d="M17 7 H47 V10 H17 Z" style={sombra} />
      <rect x="29" y="39" width="6" height="8" style={sombra} />
      <path d="M23 47 H41 L43 53 H21 Z" style={oro} />
      <rect x="18" y="53" width="28" height="5" rx="1" style={sombra} />
    </svg>
  )
}
