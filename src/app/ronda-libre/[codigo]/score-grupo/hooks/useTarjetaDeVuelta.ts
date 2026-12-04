import { useEffect } from 'react'
import type { EstadoDelAnotador } from '@/golf/ronda-libre/permisos'
import { tardiosUsadosDespuesDe } from '@/lib/data/anotador-de-tarjeta'

/**
 * ¿La tarjeta de torneo volvió a este teléfono después de pasar por otro (A→B→A)? Sí si este teléfono la anota con un
 * turno MAYOR que el de la ronda que tiene pintada y ya no le queda cola. Cubre las tres vueltas: de 'desactivado', de
 * 'entregando' (entregó lo suyo como tardío) y la del teléfono que nunca salió de 'anota' porque estuvo sin señal todo
 * el turno del otro. Lo que tiene en pantalla (y en el respaldo local) es de antes: «Siguiente» lo reenviaría con el
 * turno nuevo y pisaría lo que anotó el otro (revisión Fable PR2, P1-1).
 */
export function tarjetaDeVuelta(i: {
  estado: EstadoDelAnotador
  /** Turno vigente que conoce el teléfono (`null` fuera de una tarjeta de torneo). */
  turno: number | null
  /** Turno de la ronda que se pintó (`null` = todavía no se pinta). */
  turnoPintado: number | null
  hayPendientes: boolean
  repintando: boolean
}): boolean {
  return i.estado === 'anota' && i.turno != null && i.turnoPintado != null && i.turno > i.turnoPintado
    && !i.hayPendientes && !i.repintando
}

/**
 * ¿El organizador usó golpes que llegaron tarde DESPUÉS de lo que este teléfono pintó (`tardiosUsadosDespuesDe`)? Este
 * teléfono, el que anota, no relee golpes mientras tiene señal: lo usado no se veía y Finalizar reenvía la tarjeta
 * completa de su pantalla (lo pisaba). Se repinta por el mismo camino A→B→A (la BD manda y lo pendiente va encima: lo
 * que anotó después en este teléfono es más nuevo que lo usado). A diferencia de la vuelta, no espera la cola vacía:
 * el repintado no borra pendientes (`olvidarRespaldoDeGolpes` no toca nada con cola).
 */
export function tardiosPorRepintar(i: {
  estado: EstadoDelAnotador
  /** Sello del último sondeo (`useAnotadorVigente.selloTardios`). */
  sello: string | null
  /** Sello de la ronda que se pintó (`useRondaGrupoData.selloPintado`). */
  selloPintado: string | null
  /** Turno de la ronda que se pintó: `null` = todavía no se pinta (nada que repintar). */
  turnoPintado: number | null
  repintando: boolean
}): boolean {
  return i.estado === 'anota' && i.turnoPintado != null && !i.repintando && tardiosUsadosDespuesDe(i.sello, i.selloPintado)
}

/**
 * Repinta desde el servidor (`useRondaGrupoData.repintarDesdeElServidor`) al volver la tarjeta (`tarjetaDeVuelta`) o
 * al usarse tardíos después de lo pintado (`tardiosPorRepintar`).
 */
export function useTarjetaDeVuelta(input: {
  estado: EstadoDelAnotador
  turno: number | null
  turnoPintado: number | null
  repintando: boolean
  /** Leído en cada render (`hayPendientes(codigo)`): al vaciarse la cola el efecto vuelve a mirar. */
  hayPendientes: boolean
  repintar: () => Promise<void>
  /** `useAnotadorVigente.selloTardios` (sin él, solo la vuelta). */
  sello?: string | null
  /** `useRondaGrupoData.selloPintado`. */
  selloPintado?: string | null
}): void {
  const { estado, turno, turnoPintado, repintando, hayPendientes, repintar, sello = null, selloPintado = null } = input
  useEffect(() => {
    if (tarjetaDeVuelta({ estado, turno, turnoPintado, repintando, hayPendientes })
      || tardiosPorRepintar({ estado, sello, selloPintado, turnoPintado, repintando })) void repintar()
  }, [estado, turno, turnoPintado, repintando, hayPendientes, repintar, sello, selloPintado])
}
