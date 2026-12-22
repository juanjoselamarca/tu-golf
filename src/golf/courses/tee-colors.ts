import { colorDeTee } from './tees-de-recorridos'
import { teeNoExisteParaElGenero } from './tee-solo-damas'

/**
 * Opciones de color de tee que se le ofrecen al jugador en orden de
 * largo, del más largo al más corto. Fuente única para el prompt de la celebración
 * de import, el banner persistente de /coach · /perfil y el endpoint
 * `/api/perfil/default-tee`. El dorado está en 48 canchas activas (22-dic-2026).
 */
export interface TeeColorOption {
  /** Valor canónico que se guarda en `profiles.default_tee_color`. */
  color: string
  /** Etiqueta visible. */
  label: string
  /** Color del swatch (CSS). */
  swatch: string
  /** Borde del swatch (para colores claros sobre fondo claro). */
  border?: string
}

export const TEE_COLOR_OPTIONS: TeeColorOption[] = [
  // Borde gris: sin él el punto negro desaparece sobre la superficie oscura (como el blanco sobre la clara).
  { color: 'negro', label: 'Negro', swatch: '#1f2937', border: '#9ca3af' },
  { color: 'azul', label: 'Azul', swatch: '#2563eb' },
  { color: 'blanco', label: 'Blanco', swatch: '#f8fafc', border: '#cbd5e1' },
  { color: 'dorado', label: 'Dorado', swatch: '#c4992a' },
  { color: 'rojo', label: 'Rojo', swatch: '#dc2626' },
]

/**
 * Las opciones del perfil que existen para ese género: a un varón no se le ofrece Rojo (es solo de damas,
 * `tee-solo-damas.ts`). Sin género, todas (los dos clientes piden el género antes de habilitar los colores).
 */
export function opcionesDeTeeParaElGenero(genero: string | null | undefined): TeeColorOption[] {
  return TEE_COLOR_OPTIONS.filter((o) => !teeNoExisteParaElGenero(o.color, genero))
}

/** Colores de tee fuera de las opciones del perfil que igual aparecen en canchas chilenas (y en el historial). */
const OTROS_SWATCHES: Record<string, Omit<TeeColorOption, 'color' | 'label'>> = {
  amarillo: { swatch: '#eab308' },
  verde: { swatch: '#16a34a' },
  naranja: { swatch: '#f97316' },
}

/**
 * Plural y femenino del catálogo («Azules», «Blancas», «Negras») → el color de `TEE_COLOR_OPTIONS`. Solo la primera
 * palabra cuenta: «Rojo Damas» y «rojo_norte_sur» se pintan rojos. (`colorDeTee` corta solo en «_» porque decide qué
 * tees son el mismo para elegir; el punto de color solo necesita el color.)
 */
function colorBase(nombre: string): string {
  const c = colorDeTee(nombre).split(/\s+/)[0]
  for (const [variante, base] of [['as', 'o'], ['es', ''], ['s', ''], ['a', 'o']] as const) {
    if (c.endsWith(variante)) {
      const candidato = c.slice(0, -variante.length) + base
      if (TEE_COLOR_OPTIONS.some((o) => o.color === candidato) || candidato in OTROS_SWATCHES) return candidato
    }
  }
  return c
}

/**
 * Punto de color de un tee por su nombre («Azul», «Blancas», «rojo_norte_sur»). `null` si no es un color conocido:
 * quien lo pinta usa un punto neutro. El blanco trae borde (si no, desaparece sobre fondo claro).
 */
export function swatchDeTee(nombre: string | null | undefined): Omit<TeeColorOption, 'color' | 'label'> | null {
  if (!nombre) return null
  const base = colorBase(nombre)
  const opcion = TEE_COLOR_OPTIONS.find((o) => o.color === base)
  if (opcion) return { swatch: opcion.swatch, border: opcion.border }
  return OTROS_SWATCHES[base] ?? null
}
