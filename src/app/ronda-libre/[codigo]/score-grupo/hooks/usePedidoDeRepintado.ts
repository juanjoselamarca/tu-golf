import { useCallback, useRef, useState } from 'react'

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

/**
 * El pedido de repintado de `useRondaGrupoData`: la próxima lectura buena lo atiende (`atendido`). Una lectura sin
 * señal (o que lanza) llama a `sinSenal`: suelta `repintando` solo si el pedido es por tardíos, y el pedido sigue.
 */
export function usePedidoDeRepintado() {
  const pedidoRef = useRef<MotivoDeRepintado | null>(null)
  const [repintando, setRepintando] = useState(false)
  const pedir = useCallback((motivo: MotivoDeRepintado) => {
    pedidoRef.current = pedidoRef.current === 'vuelta' ? 'vuelta' : motivo
    setRepintando(true)
  }, [])
  const atendido = useCallback(() => {
    pedidoRef.current = null
    setRepintando(false)
  }, [])
  const sinSenal = useCallback(() => {
    if (pedidoRef.current === 'tardios') setRepintando(false)
  }, [])
  const hayPedido = useCallback(() => pedidoRef.current !== null, [])
  return { repintando, pedir, atendido, sinSenal, hayPedido }
}
