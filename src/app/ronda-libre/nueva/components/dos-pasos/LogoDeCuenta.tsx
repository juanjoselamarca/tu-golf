/** El logo G+ de Golfers+ (`public/icon.svg`, recortado al círculo): marca a quien tiene cuenta. Colores de marca: iguales en los dos temas. */
export function LogoDeCuenta() {
  return (
    <svg role="img" aria-label="Con cuenta en Golfers+" width={18} height={18} viewBox="22.5 22.5 135 135" style={{ flex: 'none', display: 'inline-block', borderRadius: '50%', boxShadow: '0 0 0 1px var(--border-md)' }}>
      <circle cx="90" cy="90" r="67.5" fill="var(--brand-dark)" />
      <path
        fill="var(--brand-light)"
        d="M73.38 111.07Q67.62 111.07 63.31 108.46Q58.99 105.84 56.6 101.15Q54.21 96.46 54.21 90.2Q54.21 83.95 56.67 79.15Q59.12 74.36 63.67 71.64Q68.21 68.93 74.48 68.93Q81.59 68.93 86.3 72.33Q91 75.72 92.36 81.77H84.5Q83.63 78.78 81.08 77.07Q78.52 75.36 74.46 75.36Q70.34 75.36 67.38 77.17Q64.42 78.97 62.88 82.3Q61.34 85.63 61.34 90.23Q61.34 94.85 62.89 98.15Q64.44 101.45 67.3 103.16Q70.15 104.87 73.98 104.87Q79.68 104.87 82.6 101.69Q85.52 98.52 86.04 93.36H75.51V88.07H93.09V110.37H86.66L86.11 104.76Q84.77 106.79 83.01 108.2Q81.25 109.62 78.9 110.34Q76.54 111.07 73.38 111.07Z"
      />
      <path fill="var(--brand)" d="M108.86 106.61V80.42H114.84V106.61ZM97.91 96.42V90.58H125.79V96.42Z" />
    </svg>
  )
}
