/**
 * View-model de la pestaña Rondas de Mi Golf: la lista por mes con sus filtros (Todas · 18 · 9) y los récords.
 * Puro: sin I/O, sin React; `ahora` entra por parámetro. No calcula golf: agrupa con `historialStatsDeRondas` y
 * `agregarRondas`.
 */
import type { DatosMiGolf, RondaMiGolf } from '@/lib/data/mi-golf'
import { agregarRondas, type MotivoFueraDeNumeros } from '@/golf/stats/rondas-normalizadas'
import { historialStatsDeRondas } from '@/golf/stats/historial'
import { formatDate } from '@/lib/format'
import { hoyEnChile } from '@/lib/fecha-chile'
import { capitalizeFirst } from '@/lib/draft/field-labels'
import { ERROR, clubVM, type BloqueVM, type ClubVM } from './vm-comun'
import { enJuegoVM, type EnJuegoVM } from './en-juego-vm'

export type FiltroDeRondas = 'todas' | '18' | '9'
export const FILTROS_DE_RONDAS: readonly FiltroDeRondas[] = ['todas', '18', '9']

export interface FilaRondaVM {
  id: string
  club: ClubVM
  fecha: string
  /** Hoyos jugados: 18 o 9 (`bucket`); en una parcial, los marcados (12); null si no se sabe. */
  hoyos: number | null
  /**
   * `total_gross` de la ronda, como en la tarjeta del historial (`RoundCard`). En bola compartida es el del equipo
   * (`fueraDePromedios` lo dice): la vista lo rotula.
   */
  gross: number
  vsPar: number | null
  /** `historical_rounds.formato_juego` y `modo_juego`: el detalle los nombra con `formatoQueSeNombra`. */
  formatoJuego: string | null
  modoJuego: string | null
  /** Por qué la ronda no cuenta en tus números (`motivoFueraDeNumeros`); null = cuenta. */
  fueraDePromedios: MotivoFueraDeNumeros | null
}

export interface MesDeRondasVM {
  /** "2026-12". */
  mes: string
  /** «Diciembre» (año en curso en Chile) o «Diciembre 2025» (otro año): `rotuloDelMes`. */
  rotulo: string
  rondas: FilaRondaVM[]
}

/** La mejor ronda de 18 o de 9 (`mejorRonda` vía `agregarRondas`), con el club oficial. */
export interface RecordVM {
  score: number
  vsPar: number
  fecha: string
  roundId: string | null
  club: ClubVM
}

export interface RondasVM {
  enJuego: EnJuegoVM
  lista: BloqueVM<{
    /** Total de rondas = filas de la lista "Todas" (sin tope). */
    total: number
    /** Récord = mejor vs par (decisión de Juanjo 9-dic); se muestra el score con su vs par. */
    record18: RecordVM | null
    record9: RecordVM | null
    porFiltro: Record<FiltroDeRondas, MesDeRondasVM[]>
  }>
}

const pasaFiltro = (r: RondaMiGolf, f: FiltroDeRondas) => f === 'todas' || r.bucket === Number(f)

/** Cabecera de un mes de la lista: sin año si es el año en curso (en Chile); con año si no. */
export function rotuloDelMes(mes: string, ahora: Date): string {
  const delAnioEnCurso = mes.slice(0, 4) === hoyEnChile(ahora).slice(0, 4)
  return capitalizeFirst(formatDate(`${mes}-01`, delAnioEnCurso ? 'mes' : 'mes-anio'))
}

function filaRondaVM(r: RondaMiGolf): FilaRondaVM {
  return {
    id: r.id, club: clubVM(r.course_name, r.clubIdFedegolf), fecha: r.played_at,
    // Una parcial cargada solo con el total no trae hoyo a hoyo: sus hoyos los dice `holes_played`.
    hoyos: r.bucket ?? (r.scores.length > 0 ? r.scores.length : r.holes_played ?? null),
    gross: r.total_gross, vsPar: r.fueraDePromedios == null ? r.vsPar : null,
    formatoJuego: r.formatoJuego, modoJuego: r.modoJuego, fueraDePromedios: r.fueraDePromedios,
  }
}

function mesesDeRondas(rondas: RondaMiGolf[], ahora: Date): MesDeRondasVM[] {
  const porId = new Map(rondas.map((r) => [r.id, r]))
  return historialStatsDeRondas(rondas).roundsByMonth.map((m) => ({
    mes: m.month,
    rotulo: rotuloDelMes(m.month, ahora),
    rondas: m.rounds.flatMap((h) => {
      const r = porId.get(h.id)
      return r ? [filaRondaVM(r)] : []
    }),
  }))
}

export function armarRondasVM(datos: DatosMiGolf, ahora: Date): RondasVM {
  const enJuego = enJuegoVM(datos, ahora)
  if (!datos.rondas.ok) return { enJuego, lista: ERROR }
  const rondas = datos.rondas.data.normalizadas
  const agregados = agregarRondas(rondas)
  const porFiltro = Object.fromEntries(
    FILTROS_DE_RONDAS.map((f) => [f, mesesDeRondas(rondas.filter((r) => pasaFiltro(r, f)), ahora)]),
  ) as Record<FiltroDeRondas, MesDeRondasVM[]>
  const porId = new Map(rondas.map((r) => [r.id, r]))
  const recordVM = (b: (typeof agregados)['bestRound18']): RecordVM | null =>
    b && {
      score: b.score, vsPar: b.vsPar, fecha: b.date, roundId: b.roundId,
      club: clubVM(b.course, b.roundId ? porId.get(b.roundId)?.clubIdFedegolf : null),
    }
  return {
    enJuego,
    lista: { estado: 'ok', total: rondas.length, record18: recordVM(agregados.bestRound18), record9: recordVM(agregados.bestRound9), porFiltro },
  }
}

