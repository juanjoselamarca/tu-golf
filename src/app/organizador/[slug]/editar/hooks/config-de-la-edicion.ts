// src/app/organizador/[slug]/editar/hooks/config-de-la-edicion.ts
//
// «Editar torneo» usa los mismos tres pasos que crear (`PasoBasico`, `PasoCancha`, `ComoJueganSection`), que trabajan
// sobre el `TournamentConfig` del borrador. Este es el ÚNICO adaptador entre el torneo guardado y esa forma:
// - `configDeLaEdicion`: el torneo → el config que pintan los pasos (una ronda: la del torneo);
// - `edicionDelConfig`: el config → lo que se guarda por `PATCH …/edicion`;
// - `aplicarCambioDeLaEdicion`: el merge de lo que cambia un paso, con la regla del % (abajo).
// Nombres de los equipos, candados y motivos no pasan por acá: los pasos no los conocen.

import type { RoundConfig, TournamentConfig, TournamentConfigPartial, TournamentFormat } from '@/lib/draft/types'
import { modoDeJuego, type ModoJuego } from '@/golf/core/rules'
import { HCP_PCT_DEFAULT, esHcpPctValido, type HcpPct } from '@/golf/core/playing-handicap'
import { opcionDeHoyosActual } from '@/golf/torneo/opciones-de-hoyos'
import type { Desempate } from '@/golf/core/desempate'
import { desempateDelTorneo } from '@/golf/torneo/desempate-del-torneo'
import { primeraSalidaElegida } from '@/golf/torneo/salidas'
import { tablaPropiaDelBorrador, tablaStablefordDelTorneo } from '@/golf/formats/tabla-stableford'
import { sonPuntosOficiales, type TablaStableford } from '@/golf/core/stableford-score'
import type { TorneoDelFormularioDeEdicion } from '@/lib/data/tournaments/editar-torneo'

/** Lo del torneo que el adaptador lleva a los pasos. */
export type TorneoDeLosPasos = Pick<TorneoDelFormularioDeEdicion,
  'name' | 'format' | 'modo_juego' | 'hcp_pct' | 'hole_count' | 'hoyo_inicio' | 'date_start' | 'cover_image_url' | 'courses'>
  & { first_tee_time?: string | null; stableford_points?: unknown; desempate?: string | null }

/** Lo que muestran los pasos, en los términos del guardado. */
export interface EdicionDeLosPasos {
  name: string
  courseId: string | null
  dateStart: string
  /** «HH:MM» elegida, o null = la de la app (la píldora «sugerido»). */
  firstTeeTime: string | null
  format: string
  modo: ModoJuego
  hcpPct: HcpPct
  holeCount: 9 | 18
  hoyoInicio: 1 | 10
  coverUrl: string
  /** La tabla propia que queda (`tablaPropiaDelBorrador`); null = la oficial (o una propia a medio escribir: la valida la pantalla). */
  stablefordPoints: TablaStableford | null
  desempate: Desempate
}

/**
 * El % que la pantalla muestra elegido al abrir: el GUARDADO, aunque el torneo sea gross (al pasar a neto es el que
 * juega: gross no lo pisa). Uno fuera de las opciones juega al 100 (`hcpPctDelTorneo`) y así se muestra.
 */
export function hcpPctAlAbrir(guardado: number | null | undefined): HcpPct {
  return esHcpPctValido(guardado) ? guardado : HCP_PCT_DEFAULT
}

/** El config de los pasos para el torneo guardado. Los hoyos, como se juegan (`opcionDeHoyosActual`). */
export function configDeLaEdicion(t: TorneoDeLosPasos): TournamentConfig {
  const hoyos = opcionDeHoyosActual(t.hole_count, t.hoyo_inicio ?? 1, t.format)
  // Los puntos con que juega (`tablaStablefordDelTorneo`): con la oficial el paso 3 abre en «Oficiales», sin tabla.
  const tabla = tablaStablefordDelTorneo({ format: t.format, stableford_points: t.stableford_points })
  return {
    ...(sonPuntosOficiales(tabla) ? {} : { stableford_config: { points_table: tabla } }),
    schema_version: 1,
    name: t.name,
    date_start: t.date_start,
    cover_image_url: t.cover_image_url,
    // Un formato fuera de los seis del borrador (uno viejo) viaja tal cual: la vista lo muestra fijo.
    format: t.format as TournamentFormat,
    modo: modoDeJuego(t.modo_juego),
    use_handicap: modoDeJuego(t.modo_juego) === 'neto',
    hcp_pct: hcpPctAlAbrir(t.hcp_pct),
    first_tee_time: primeraSalidaElegida(t.first_tee_time),
    desempate: desempateDelTorneo({ format: t.format, desempate: t.desempate }),
    categories: [],
    rounds: [{
      round_number: 1, date: t.date_start, course_id: t.courses?.id ?? null,
      hole_count: hoyos.holeCount === 9 ? 9 : 18, hoyo_inicio: hoyos.hoyoInicio === 10 ? 10 : 1,
      tee_assignment_mode: 'per_player',
    }],
    registration: { mode: 'open_with_code' },
    prizes: [],
    is_practice: false,
    pending_confirmations: [],
  }
}

/** Lo que se guarda, leído del config de los pasos. */
export function edicionDelConfig(c: TournamentConfig): EdicionDeLosPasos {
  const ronda = c.rounds[0]
  const hoyos = opcionDeHoyosActual(ronda?.hole_count, ronda?.hoyo_inicio ?? 1, c.format)
  return {
    name: c.name,
    courseId: ronda?.course_id ?? null,
    dateStart: c.date_start ?? '',
    firstTeeTime: primeraSalidaElegida(c.first_tee_time),
    format: c.format,
    modo: modoDeJuego(c.modo),
    hcpPct: hcpPctAlAbrir(c.hcp_pct),
    holeCount: hoyos.holeCount === 9 ? 9 : 18,
    hoyoInicio: hoyos.hoyoInicio === 10 ? 10 : 1,
    coverUrl: c.cover_image_url ?? '',
    stablefordPoints: tablaPropiaDelBorrador(c),
    desempate: c.desempate ?? 'empate',
  }
}

/**
 * Aplica lo que cambia un paso. La regla del %: lo cambia SOLO el selector del hándicap de juego (un cambio que trae
 * únicamente `hcp_pct`). Crear lo vuelve a 100 en el mismo cambio que pasa a gross o a otro formato
 * (`hcpPctTrasCambio`); al editar eso se ignora: gross no pisa el % guardado y volver a neto lo recupera (el % que
 * juega lo decide `hcpPctEfectivo` igual). La fecha de la ronda sigue a la de inicio (`PasoBasico` las mueve juntas).
 */
export function aplicarCambioDeLaEdicion(c: TournamentConfig, partial: TournamentConfigPartial): TournamentConfig {
  const soloElPct = Object.keys(partial).length === 1 && 'hcp_pct' in partial
  if (soloElPct) return { ...c, hcp_pct: partial.hcp_pct }
  // Categorías y premios no se editan desde los pasos acá (no viajan en `…/edicion`). Las rondas llegan enteras
  // (`aplicarCambioDeRonda`); una marca de borrado (solo la usa la lista de varias rondas, que acá no se muestra) se descarta.
  const { hcp_pct: _correccion, categories: _c, prizes: _p, rounds, ...resto } = partial
  const rondas = rounds?.filter((r): r is RoundConfig => !('_delete' in r))
  return { ...c, ...resto, ...(rondas ? { rounds: rondas } : {}) }
}
