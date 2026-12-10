'use client'

// «Abrir inscripciones» de un torneo en borrador desde el panel del evento: la misma acción que la barra del panel del
// torneo (`open_inscriptions` de /api/game, que valida al organizador en el servidor) y los mismos avisos. Al abrir,
// recuerda el torneo como abierto (la tarjeta cambia al tiro, sin esperar la relectura) y relee la página.

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/hooks/useToast'
import { abrirInscripcionesDelTorneo } from '@/lib/data/tournaments/abrir-inscripciones'
import { avisoAlAbrirInscripciones, tituloAlAbrirInscripciones } from '@/app/organizador/[slug]/jugadores/hooks/useTournamentLifecycle'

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
   * portada no la ve nadie). Si uno falla se dice cuál y se relee: lo ya abierto queda abierto y el botón sigue para el
   * que falta.
   */
  const abrir = useCallback(async (torneoIds: readonly string[]) => {
    const pendientes = torneoIds.filter((id) => !yaAbiertos.current.has(id))
    if (candado.current || pendientes.length === 0) return
    candado.current = true
    setAbriendo(pendientes[0])
    try {
      for (const torneoId of pendientes) {
        setAbriendo(torneoId)
        const r = await abrirInscripcionesDelTorneo(torneoId)
        if (!r.ok) {
          showError(r.titulo, r.texto)
          // El pedido pudo llegar y perderse la respuesta (señal de cancha): se relee para que el panel muestre el
          // estado real y no quede un botón que a cada toque responde 409.
          router.refresh()
          return
        }
        yaAbiertos.current.add(torneoId)
        setAbiertos(new Set(yaAbiertos.current))
      }
      // En un evento inscribe el comité: «Ya puedes armar la lista».
      showSuccess(tituloAlAbrirInscripciones(true), avisoAlAbrirInscripciones(true))
      router.refresh()
    } finally {
      candado.current = false
      setAbriendo(null)
    }
  }, [router, showError, showSuccess])

  return { abriendo, abiertos, abrir }
}
