'use client'

// «Abrir inscripciones» de un torneo en borrador desde el panel del evento: la misma acción que la barra del panel del
// torneo (`open_inscriptions` de /api/game, que valida al organizador en el servidor) y los mismos avisos. Al abrir,
// recuerda el torneo como abierto (la tarjeta cambia al tiro, sin esperar la relectura) y relee la página.

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/hooks/useToast'
import { abrirInscripcionesDelTorneo } from '@/lib/data/tournaments/abrir-inscripciones'

/** Un torneo a abrir, con el nombre que se le dice al organizador si falla. */
export interface TorneoParaAbrir { id: string; nombre: string }

/** El aviso de «Abrir el evento» con todo abierto: lo que sigue es armar cada lista desde «Preparar». */
export function avisoDelEventoAbierto(cuantos: number): { titulo: string; texto: string } {
  return {
    titulo: 'Evento abierto',
    texto: cuantos === 2
      ? 'Ya puedes armar la lista de cada torneo desde su «Preparar».'
      : 'Ya puedes armar su lista desde «Preparar».',
  }
}

/**
 * Qué torneo se está abriendo (para «Abriendo...» en su botón), cuáles ya se abrieron acá y la acción. Un toque a la
 * vez: el candado es un ref, así dos toques seguidos (antes de que React vuelva a pintar) no mandan dos pedidos. Un
 * torneo ya abierto no se vuelve a pedir: `router.refresh()` no se espera y sin esto el botón volvía a estar y el 2º
 * toque recibía el 409 «Solo se pueden abrir inscripciones desde un torneo en borrador».
 */
export function useAbrirInscripciones() {
  const router = useRouter()
  const { showError, showSuccess } = useToast()
  const [abriendo, setAbriendo] = useState<string | null>(null)
  const [abiertos, setAbiertos] = useState<ReadonlySet<string>>(() => new Set())
  const candado = useRef(false)
  const yaAbiertos = useRef<Set<string>>(new Set())

  /**
   * «Abrir el evento»: abre los torneos en borrador que se le pasen, uno tras otro (Fable 9-dic: con uno en borrador la
   * portada no la ve nadie). Si uno falla se dice cuál (y si el otro ya quedó abierto) y se relee: lo abierto queda
   * abierto y el botón sigue para el que falta.
   */
  const abrir = useCallback(async (torneos: readonly TorneoParaAbrir[]) => {
    const pendientes = torneos.filter((t) => !yaAbiertos.current.has(t.id))
    if (candado.current || pendientes.length === 0) return
    candado.current = true
    setAbriendo(pendientes[0].id)
    const abiertosAhora: string[] = []
    try {
      for (const torneo of pendientes) {
        setAbriendo(torneo.id)
        const r = await abrirInscripcionesDelTorneo(torneo.id)
        if (!r.ok) {
          const yaAbierto = abiertosAhora.length > 0 ? ` «${abiertosAhora.join('» y «')}» sí quedó abierto.` : ''
          const motivo = /[.!?]$/.test(r.texto) ? r.texto : `${r.texto}.`
          showError(`«${torneo.nombre}» no se abrió`, `${motivo}${yaAbierto}`)
          // El pedido pudo llegar y perderse la respuesta (señal de cancha): se relee para que el panel muestre el
          // estado real y no quede un botón que a cada toque responde 409.
          router.refresh()
          return
        }
        yaAbiertos.current.add(torneo.id)
        abiertosAhora.push(torneo.nombre)
        setAbiertos(new Set(yaAbiertos.current))
      }
      const aviso = avisoDelEventoAbierto(pendientes.length)
      showSuccess(aviso.titulo, aviso.texto)
      router.refresh()
    } finally {
      candado.current = false
      setAbriendo(null)
    }
  }, [router, showError, showSuccess])

  return { abriendo, abiertos, abrir }
}
