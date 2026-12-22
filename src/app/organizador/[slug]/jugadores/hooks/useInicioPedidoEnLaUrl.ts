'use client'

import { useEffect, useRef } from 'react'
import { useSearchParams } from 'next/navigation'
import { PARAMETRO_ABRIR_INICIO } from '@/golf/torneo/entrada-del-evento'
import { torneoSinEmpezar } from '@/golf/tournament-status'

/**
 * «Iniciar» del panel del evento llega con `?iniciar=1` (`rutaParaIniciarElTorneo`): abre UNA vez la hoja «Revisar e
 * iniciar» de siempre (que pide confirmar; nada se inicia solo) y saca el parámetro de la URL, para que recargar o volver
 * no la reabra. Un torneo ya iniciado o terminado no tiene hoja: solo se limpia la URL.
 */
export function useInicioPedidoEnLaUrl(abrirHoja: () => void, status: string | null | undefined) {
  const pedido = useSearchParams()?.get(PARAMETRO_ABRIR_INICIO) === '1'
  const atendido = useRef(false)
  useEffect(() => {
    if (!pedido || atendido.current) return
    atendido.current = true
    if (torneoSinEmpezar(status)) abrirHoja()
    const resto = new URLSearchParams(window.location.search)
    resto.delete(PARAMETRO_ABRIR_INICIO)
    const q = resto.toString()
    // Estado null (como `usePestanaDelPanel`): así Next actualiza `useSearchParams` sin ir al servidor.
    window.history.replaceState(null, '', `${window.location.pathname}${q ? `?${q}` : ''}`)
  }, [pedido, status, abrirHoja])
}
