import { useCallback, useRef, useState } from 'react'
import { captureError } from '@/lib/error-tracking'
import { leerPendientes, loadGroupFuera, loadGroupScores, loadGroupTeamScores } from '@/lib/ronda/score-storage'

/**
 * Por qué se repinta la tarjeta desde el servidor:
 *   · 'vuelta': la tarjeta de torneo volvió a este teléfono (A→B→A). Lo que tiene en pantalla es de antes de que la
 *     anotara otro: mientras no se repinta, la pantalla queda congelada (anotar encima pisaría lo del otro; revisión
 *     Fable PR2, P1-1), también sin señal.
 *   · 'tardios': el organizador usó golpes que llegaron tarde. La pantalla es la del anotador vigente, solo le falta lo
 *     usado: sin señal se descongela (nunca se deja al anotador sin poder anotar) y el pedido sigue pendiente.
 * Un pedido 'vuelta' no se rebaja a 'tardios' hasta atenderse.
 */
export type MotivoDeRepintado = 'vuelta' | 'tardios'

/** Lo anotado en este teléfono (respaldo + pendientes): si cambia durante una lectura, el anotador siguió anotando. */
function firmaDeLoAnotado(codigo: string): string {
  return JSON.stringify([loadGroupScores(codigo), loadGroupFuera(codigo), loadGroupTeamScores(codigo), leerPendientes(codigo)])
}

/** Relecturas seguidas por tardíos antes de pintar igual (un anotador que no para de anotar no deja la tarjeta sin lo usado). */
const MAX_RELECTURAS_POR_TARDIOS = 3

/** Lo que hace una lectura buena con el pedido (`alLlegar`): releer, o pintar (borrando antes el respaldo local o no). */
export type PasoDelRepintado = 'releer' | 'pintar' | 'pintar_sin_respaldo'

/**
 * El pedido de repintado de `useRondaGrupoData`: la próxima lectura buena lo atiende (`atendido`). Una lectura sin
 * señal (o que lanza) llama a `sinSenal`: suelta `repintando` solo si el pedido es por tardíos, y el pedido sigue.
 * Cada lectura toma `alSalir()` al partir y, si hay pedido, pregunta `alLlegar(...)` antes de pintar:
 *   · 'vuelta' → 'pintar_sin_respaldo': el respaldo local es de antes de que la anotara otro.
 *   · 'tardios' → el respaldo se queda: es del anotador vigente, y la BD igual le gana en cada hoyo que tiene. Si lo
 *     anotado cambió mientras volaba la lectura (o el pedido llegó con ella en vuelo), lo leído puede ser de antes de un
 *     golpe que ya salió de la cola: pintarlo mostraría el valor viejo y Finalizar lo reenviaría. Se relee
 *     (hasta `MAX_RELECTURAS_POR_TARDIOS` veces seguidas; después se pinta igual).
 */
export function usePedidoDeRepintado(codigo: string) {
  const pedidoRef = useRef<MotivoDeRepintado | null>(null)
  const relecturasRef = useRef(0)
  const [repintando, setRepintando] = useState(false)
  const pedir = useCallback((motivo: MotivoDeRepintado) => {
    pedidoRef.current = pedidoRef.current === 'vuelta' ? 'vuelta' : motivo
    setRepintando(true)
  }, [])
  const atendido = useCallback(() => {
    pedidoRef.current = null
    relecturasRef.current = 0
    setRepintando(false)
  }, [])
  const alSalir = useCallback(() => ({ firma: pedidoRef.current === 'tardios' ? firmaDeLoAnotado(codigo) : null }), [codigo])
  const alLlegar = useCallback((lectura: { firma: string | null }): PasoDelRepintado => {
    if (pedidoRef.current !== 'tardios') return 'pintar_sin_respaldo'
    const cambio = lectura.firma === null || lectura.firma !== firmaDeLoAnotado(codigo)
    if (cambio && relecturasRef.current < MAX_RELECTURAS_POR_TARDIOS) { relecturasRef.current += 1; return 'releer' }
    // Se pinta aunque lo anotado siguió cambiando: queda constancia para auditar la tarjeta si algo no calza.
    if (cambio) void captureError(new Error('repintado por tardíos: tope de relecturas'), { context: 'score_grupo_repintado.tope', level: 'warning', meta: { codigo } })
    return 'pintar'
  }, [codigo])
  const sinSenal = useCallback(() => {
    if (pedidoRef.current === 'tardios') setRepintando(false)
  }, [])
  const hayPedido = useCallback(() => pedidoRef.current !== null, [])
  return { repintando, pedir, atendido, sinSenal, hayPedido, alSalir, alLlegar }
}
