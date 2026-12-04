import { useEffect, useRef } from 'react'
import type { EstadoDelAnotador } from '@/golf/ronda-libre/permisos'
import { tardiosUsadosDespuesDe } from '@/lib/data/anotador-de-tarjeta'
import type { MotivoDeRepintado } from './usePedidoDeRepintado'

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
 * Un pedido por situación (turnos y sellos): si la lectura del repintado vuelve sin señal, el pedido queda pendiente y
 * lo atiende la próxima lectura buena de `useRondaGrupoData` (reintento de 15 s); por tardíos suelta `repintando` ya
 * (el anotador vigente nunca queda congelado sin señal, `usePedidoDeRepintado`). No se vuelve a pedir lo mismo: cada
 * pedido congelaría la pantalla otra vez mientras no hay señal.
 * Si el próximo sondeo trae otra situación (otro sello u otro turno), se pide de nuevo.
 */
export function useTarjetaDeVuelta(input: {
  estado: EstadoDelAnotador
  turno: number | null
  turnoPintado: number | null
  repintando: boolean
  /** Leído en cada render (`hayPendientes(codigo)`): al vaciarse la cola el efecto vuelve a mirar. */
  hayPendientes: boolean
  repintar: (motivo: MotivoDeRepintado) => Promise<void>
  /** `useAnotadorVigente.selloTardios` (sin él, solo la vuelta). */
  sello?: string | null
  /** `useRondaGrupoData.selloPintado`. */
  selloPintado?: string | null
}): void {
  const { estado, turno, turnoPintado, repintando, hayPendientes, repintar, sello = null, selloPintado = null } = input
  const pedidoRef = useRef<string | null>(null)
  useEffect(() => {
    const vuelta = tarjetaDeVuelta({ estado, turno, turnoPintado, repintando, hayPendientes })
    if (!vuelta && !tardiosPorRepintar({ estado, sello, selloPintado, turnoPintado, repintando })) {
      // Con `repintando` todavía en curso no se olvida el pedido (vuelve a mirarse al soltarse).
      if (!repintando) pedidoRef.current = null
      return
    }
    const situacion = `${turno}|${turnoPintado}|${sello}|${selloPintado}`
    if (pedidoRef.current === situacion) return
    pedidoRef.current = situacion
    void repintar(vuelta ? 'vuelta' : 'tardios')
  }, [estado, turno, turnoPintado, repintando, hayPendientes, repintar, sello, selloPintado])
}
