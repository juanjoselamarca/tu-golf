import { useState, type Dispatch, type SetStateAction } from 'react'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import type { Category, Player } from '../types'

/**
 * Cambiar la categoría de un inscrito desde la tabla del panel. En una copa (LB Open) la categoría es el lado
 * (Junior/Senior) y quien se inscribió por link llega sin ella. Optimista: la tabla cambia al tiro y, si el servidor
 * no la guarda, vuelve a la de antes con un aviso. Un cambio a la vez por jugador (`guardandoId`).
 */
export function useCategoriaDeInscrito({ slug, categories, setPlayers }: {
  slug: string
  categories: Category[]
  setPlayers: Dispatch<SetStateAction<Player[]>>
}) {
  const { showError } = useToast()
  const [guardandoId, setGuardandoId] = useState<string | null>(null)

  const ponerCategoria = (playerId: string, categoryId: string | null) => {
    const cat = categoryId ? categories.find((c) => c.id === categoryId) ?? null : null
    setPlayers((ps) => ps.map((p) => (p.id === playerId
      ? { ...p, category_id: categoryId, categories: cat ? { name: cat.name } : null }
      : p)))
  }

  const cambiarCategoria = async (player: Player, categoryId: string | null) => {
    const antes = player.category_id ?? null
    if (antes === categoryId || guardandoId) return
    setGuardandoId(player.id)
    ponerCategoria(player.id, categoryId)
    try {
      const res = await fetch(`/api/torneos/${encodeURIComponent(slug)}/players/${player.id}/categoria`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category_id: categoryId }),
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string }
        throw new Error(body.error || 'No se pudo guardar la categoría. Intenta de nuevo.')
      }
    } catch (err) {
      ponerCategoria(player.id, antes)
      const mensaje = err instanceof Error && err.message !== 'Failed to fetch'
        ? err.message
        : 'Sin conexión. Revisa la señal e intenta de nuevo.'
      void captureError(err, { context: 'organizador-jugadores.categoria', level: 'warning', meta: { playerId: player.id } })
      showError('No se guardó la categoría', mensaje)
    } finally {
      setGuardandoId(null)
    }
  }

  return { cambiarCategoria, guardandoId }
}
