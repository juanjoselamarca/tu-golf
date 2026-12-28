import type { TorneoDeLaTarjetaParaNeto } from '@/golf/leaderboard/neto-en-vivo'
// ─── Tipos locales de la vista live de ronda-libre ([codigo]/page.tsx) ──────
// Extraídos del componente monolítico durante el refactor (job "Resultados v2").
// Los tipos de dominio (RondaLibre, Jugador, etc.) viven en @/types/ronda.

import type { RondaLibre } from '@/types/ronda'
import type { Equipo } from '@/lib/ronda/team-ranking'

/** Equipo de una ronda por equipos (best_ball / scramble / foursome). Una sola definición: la del ranking. */
export type { Equipo }

/** Resultado del fetch de la ronda + datos derivados de cancha y handicaps. */
export interface RondaLibreBundle {
  ronda: RondaLibre
  parMap: Record<number, number>
  siMap: Record<number, number>
  /** Handicap que PUNTÚA (9h en rondas de 9h: reparte strokes; con el % de la ronda — `hcp_pct`). */
  courseHcpMap: Record<string, number>
  /** Course handicap COMPLETO (100 %): solo el ajuste WHS de la tarjeta del historial (Regla 3.1b). */
  courseHcpCompletoMap: Record<string, number>
  /** Course handicap COMPLETO (18h) para la columna HCP. En 18h == courseHcpMap. */
  displayHcpMap: Record<string, number>
  /** Jugadores sin índice declarado (WHS 3.1b): la estimación de sus hoyos concedidos topa en par + 5. */
  sinIndice: string[]
  equipos: Equipo[]
  /**
   * Torneo de la tarjeta para el neto en vivo de la copa (`netoEnVivoDeLaTarjeta`). null = no aplica (no es tarjeta de
   * torneo con forma de copa de 9, o no tiene torneo). `undefined` (clave ausente) = no se pudo leer o un deploy
   * anterior: el visor conserva el último que tenía, como con `parMap` vacío.
   */
  torneo?: TorneoDeLaTarjetaParaNeto | null
}

/**
 * Estado de la carga de la ronda:
 * - `ok`: datos cargados.
 * - `not_found`: 404 real (código inexistente) → mostrar pantalla "no encontrada".
 * - `transient`: error de red/auth → reintentar en el próximo poll, conservar data previa.
 * - `error`: excepción → mostrar UI de reintento.
 */
/**
 * Qué faltó para armar el neto público de una ronda neto. `hoyos`: sin par ni SI (cancha sin hoyos o su lectura
 * caída de forma permanente), el motor no sabe en qué hoyos recibe golpes nadie, tampoco un equipo con hándicap
 * fijado. `ratings`: faltan los course ratings de los jugadores; un equipo con hándicap fijado no los necesita.
 * Si faltan los dos, gana `hoyos`.
 */
export type MotivoNetoPublicoSinLeer = 'hoyos' | 'ratings'

export type LoadRondaResult =
  | ({ status: 'ok' } & RondaLibreBundle & {
      /**
       * Segundos que el dato llevaba guardado en el CDN al llegar (header `Age`;
       * 0 si vino recién armado). Con esto la UI muestra la antigüedad REAL del
       * dato sin depender del reloj del teléfono.
       */
      edadSegundos?: number
      /**
       * Qué muestra la respuesta PÚBLICA (la de un visor sin sesión): regla
       * canónica `vistaPublica` (src/lib/data/tournaments/vista-publica.ts).
       */
      vista?: import('@/lib/data/tournaments/vista-publica').VistaPublica
      /**
       * La escala del HCP visible de la tarjeta falló de forma permanente y el HCP va a 18 (`cargarRondaLibreEnVivo`):
       * la respuesta no se guarda en el CDN.
       */
      escalaDelHcpSinLeer?: boolean
      /**
       * La ronda neto no pudo armar su neto público por una falla permanente (`cargarRondaLibreEnVivo`), y qué faltó:
       * se publica solo bruto, con aviso de error, y la respuesta no se guarda en el CDN. null = el neto se armó.
       */
      netoPublicoSinLeer?: MotivoNetoPublicoSinLeer | null
    })
  | { status: 'not_found' }
  | { status: 'transient' }
  | { status: 'error' }
