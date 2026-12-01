import { useEffect } from 'react'
import type { EstadoDelAnotador } from '@/golf/ronda-libre/permisos'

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

/** Al volver la tarjeta (`tarjetaDeVuelta`), repinta desde el servidor (`useRondaGrupoData.repintarDesdeElServidor`). */
export function useTarjetaDeVuelta(input: {
  estado: EstadoDelAnotador
  turno: number | null
  turnoPintado: number | null
  repintando: boolean
  /** Leído en cada render (`hayPendientes(codigo)`): al vaciarse la cola el efecto vuelve a mirar. */
  hayPendientes: boolean
  repintar: () => Promise<void>
}): void {
  const { estado, turno, turnoPintado, repintando, hayPendientes, repintar } = input
  useEffect(() => {
    if (tarjetaDeVuelta({ estado, turno, turnoPintado, repintando, hayPendientes })) void repintar()
  }, [estado, turno, turnoPintado, repintando, hayPendientes, repintar])
}
