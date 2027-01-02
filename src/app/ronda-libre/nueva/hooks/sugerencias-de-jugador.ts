/**
 * Qué se le sugiere al escribir el nombre de un jugador en «Nueva ronda»: primero los invitados que el creador ya
 * escribió en rondas anteriores (con su índice y su tee de la última vez), después las cuentas Golfers+ que calzan.
 *
 * El 30-dic-2026, 39 de los 77 invitados de los últimos 6 meses eran alguien que el mismo creador ya había escrito, y
 * 4 de 77 tenían el nombre de una cuenta (esa ronda no les quedó en su historial): de ahí `cuentaQueCalza`, que
 * pregunta una vez «¿Es X?» cuando el nombre escrito calza con una sola cuenta.
 */
import { teeNoExisteParaElGenero } from '@/golf/courses/tee-solo-damas'
import type { JugadorReciente, RondaReciente } from '@/lib/data/ronda-libre-nueva'
import type { SearchResult } from './usePlayerSearch'

export interface SugerenciaDeJugador {
  /** Única en la lista: el perfil si lo tiene, si no el nombre normalizado. */
  clave: string
  nombre: string
  indice: number | null
  /** Tee de la última vez (solo invitados recordados); `null` = hereda el de la ronda. */
  tee: string | null
  perfilId: string | null
  genero: string | null
  origen: 'reciente' | 'cuenta'
}

/** Recordados que se muestran con el campo vacío, antes de escribir. */
export const RECORDADOS_SIN_ESCRIBIR = 4
/** Tope de la lista al escribir (recordados + cuentas): más no cabe sobre el teclado. */
export const SUGERENCIAS_MAXIMAS = 5

/** Minúsculas, sin tildes y con un espacio entre palabras: «José  Pérez» y «jose perez» son el mismo nombre. */
export function normalizarNombre(nombre: string): string {
  return nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ')
}

/** El texto escrito es el comienzo del nombre o de una de sus palabras: «ro» calza con «Rodrigo» y «Ana Rojas». */
function calza(nombre: string, texto: string): boolean {
  const n = normalizarNombre(nombre)
  return n.startsWith(texto) || n.split(' ').some(p => p.startsWith(texto))
}

/** El tee con que jugó la última vez, como existe en la cancha de hoy (el mismo, o su color en otra combinación de nueves); sin uno: null. */
type TeeDeHoy = (tee: string) => string | null

/**
 * La gente con que ha jugado, una vez cada persona (misma cuenta o mismo nombre; sin el creador), con los datos de la
 * ronda MÁS reciente en que estuvo y en cuántas rondas jugó. Las rondas llegan de la más nueva a la más vieja, así que
 * salen ordenados por recencia.
 */
function conQuienesHaJugado(rondas: RondaReciente[]): { jugador: JugadorReciente; rondas: number }[] {
  const gente: { jugador: JugadorReciente; rondas: number; ultima: RondaReciente }[] = []
  const porPerfil = new Map<string, number>()
  const porNombre = new Map<string, number>()
  for (const r of rondas) {
    for (const j of r.jugadores) {
      const nombre = normalizarNombre(j.nombre)
      if (j.esCreador || !nombre) continue
      let i = (j.perfilId ? porPerfil.get(j.perfilId) : undefined) ?? porNombre.get(nombre)
      if (i === undefined) {
        i = gente.push({ jugador: j, rondas: 1, ultima: r }) - 1
      } else if (gente[i].ultima !== r) {
        gente[i].rondas += 1
        gente[i].ultima = r
      }
      if (j.perfilId && !porPerfil.has(j.perfilId)) porPerfil.set(j.perfilId, i)
      if (!porNombre.has(nombre)) porNombre.set(nombre, i)
    }
  }
  return gente
}

/**
 * Su índice y su tee de la última vez. El tee solo vale si existe para su género (el Rojo es solo de damas): si no, null,
 * y hereda el de la ronda con la misma regla (`teeDelRival`).
 */
function comoSugerencia(j: JugadorReciente, teeDeHoy: TeeDeHoy): SugerenciaDeJugador {
  const genero = j.genero ?? null
  return {
    clave: j.perfilId ?? normalizarNombre(j.nombre),
    nombre: j.nombre.trim(),
    indice: j.handicap,
    tee: j.tees && !teeNoExisteParaElGenero(j.tees, genero) ? teeDeHoy(j.tees) : null,
    perfilId: j.perfilId,
    genero,
    origen: 'reciente',
  }
}

/** La gente de rondas anteriores, del más reciente al más antiguo: lo que se sugiere al escribir un nombre. */
export function jugadoresRecordados(rondas: RondaReciente[], teeDeHoy: TeeDeHoy): SugerenciaDeJugador[] {
  return conQuienesHaJugado(rondas).map(g => comoSugerencia(g.jugador, teeDeHoy))
}

/** «Has jugado con»: la misma gente, primero con quien más juega; con las mismas rondas, el más reciente. */
export function jugadoresFrecuentes(rondas: RondaReciente[], teeDeHoy: TeeDeHoy): SugerenciaDeJugador[] {
  return conQuienesHaJugado(rondas).sort((a, b) => b.rondas - a.rondas).map(g => comoSugerencia(g.jugador, teeDeHoy))
}

interface Args {
  /** Lo escrito en el campo. */
  texto: string
  recordados: SugerenciaDeJugador[]
  /** Resultados de `/api/profiles/search` para `texto` (vacío mientras busca o con menos de 2 letras). */
  cuentas: SearchResult[]
  /** Nombres (normalizados) y perfiles que ya están en la ronda: no se proponen dos veces. */
  nombresEnLaRonda: ReadonlySet<string>
  perfilesEnLaRonda: ReadonlySet<string>
}

/** ¿Todavía no está en la ronda, ni por su nombre ni por su cuenta? */
export function estaLibre(s: { nombre: string; perfilId: string | null }, { nombresEnLaRonda, perfilesEnLaRonda }: Pick<Args, 'nombresEnLaRonda' | 'perfilesEnLaRonda'>): boolean {
  return !nombresEnLaRonda.has(normalizarNombre(s.nombre)) && !(s.perfilId && perfilesEnLaRonda.has(s.perfilId))
}

export function sugerenciasDeJugador({ texto, recordados, cuentas, nombresEnLaRonda, perfilesEnLaRonda }: Args): SugerenciaDeJugador[] {
  const libre = (s: { nombre: string; perfilId: string | null }) => estaLibre(s, { nombresEnLaRonda, perfilesEnLaRonda })
  const buscado = normalizarNombre(texto)
  const disponibles = recordados.filter(libre)
  if (!buscado) return disponibles.slice(0, RECORDADOS_SIN_ESCRIBIR)

  const deRecordados = disponibles.filter(r => calza(r.nombre, buscado)).slice(0, SUGERENCIAS_MAXIMAS)
  const yaListados = new Set(deRecordados.flatMap(r => (r.perfilId ? [r.perfilId] : [])))
  const deCuentas: SugerenciaDeJugador[] = cuentas
    .filter(c => !yaListados.has(c.id) && libre({ nombre: c.name, perfilId: c.id }))
    .map(c => ({
      clave: c.id, nombre: c.name, indice: c.indice, tee: null, perfilId: c.id, genero: c.genero ?? null, origen: 'cuenta',
    }))
  return [...deRecordados, ...deCuentas].slice(0, SUGERENCIAS_MAXIMAS)
}

/**
 * La única cuenta cuyo nombre empieza con lo escrito, palabra completa («Diego» → «Diego Aguirre», no «Diegoberto»):
 * se pregunta «¿Es Diego Aguirre?». Con dos cuentas posibles no se adivina (`null`), y tampoco con una sola letra.
 */
export function cuentaQueCalza(nombre: string, cuentas: SearchResult[], perfilesEnLaRonda: ReadonlySet<string>): SearchResult | null {
  const buscado = normalizarNombre(nombre)
  if (buscado.length < 2) return null
  const posibles = cuentas.filter(c => {
    if (perfilesEnLaRonda.has(c.id)) return false
    const n = normalizarNombre(c.name)
    return n === buscado || n.startsWith(`${buscado} `)
  })
  return posibles.length === 1 ? posibles[0] : null
}
