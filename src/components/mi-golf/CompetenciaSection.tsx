// Sección server (async) de la pestaña Torneos (CompetenciaTab). Hace su propio fetch vía
// la capa de datos y arma los props de CompetenciaTab (client). Vive dentro de un
// <Suspense> en page.tsx, así que streamea independiente de las otras pestañas.
import { createClient } from '@/utils/supabase/server'
import { CompetenciaTab } from './CompetenciaTab'
import { loadCompetenciaData, loadUltimaRondaDetalle, loadActiveRondaScores } from '@/lib/data/dashboard'
import {
  buildFinishedRondas,
  injectUltimaRondaDetalle,
  enrichPlaying,
  proximoTorneo,
  enrichOrganizing,
  buildFinalizados,
} from '@/lib/mi-golf/dashboard-derive'
import { getUltimaRondaReciente } from '@/lib/mi-golf/ultima-ronda'
import type { ComunidadMensaje } from '@/lib/mi-golf/types'
import { posicionDeRondaEnCurso, type PosicionEnLaRonda } from '@/golf/ronda-libre/progreso-de-ronda'
import { indiceVisible } from '@/golf/core/indice-visible'
import { esRondaCerrada } from '@/golf/ronda-libre/estado-ronda'
import { mejoresDelMes } from '@/golf/stats/mejor-del-mes'
import { fetchTarjetasQueAnoto, type TarjetaQueAnoto } from '@/lib/data/tournaments/tarjetas-que-anoto'
import { captureError } from '@/lib/error-tracking'
import { fetchEventosDelOrganizador } from '@/lib/data/torneos-dos-formatos'

export async function CompetenciaSection({ userId, userName }: { userId: string; userName: string }) {
  const supabase = await createClient()
  // «Tus tarjetas» en paralelo con el resto. Si falla, Mi Golf se ve igual sin la sección (y se reporta).
  const tarjetasPromesa: Promise<TarjetaQueAnoto[]> = fetchTarjetasQueAnoto(supabase, userId).catch((err: unknown) => {
    captureError(err instanceof Error ? err : new Error(String(err)), { context: 'mi_golf_tus_tarjetas', level: 'warning' })
    return []
  })
  // Los eventos de dos formatos que organiza: sus torneos van juntos en «Organizando» (nunca falla: sin eventos).
  const eventosPromesa = fetchEventosDelOrganizador(supabase, userId)
  const data = await loadCompetenciaData(supabase, userId)

  const fechaHoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const now = Date.now()

  const activeRonda = data.rondasLibres.find((r) => !esRondaCerrada(r.estado)) ?? null
  const finishedRondasRaw = data.rondasLibres.filter((r) => esRondaCerrada(r.estado))
  let finishedRondas = buildFinishedRondas(finishedRondasRaw, data.historico, data.rondasNormalizadas)

  // Detalle hoyo-por-hoyo solo de la última ronda del día (UltimaRondaHero), por el
  // `id` de la fila histórica que ya se emparejó con ESA ronda (buildFinishedRondas).
  const ultima = getUltimaRondaReciente(finishedRondas, fechaHoy)
  if (ultima?.historicoId) {
    const detalle = await loadUltimaRondaDetalle(supabase, ultima.historicoId)
    finishedRondas = injectUltimaRondaDetalle(finishedRondas, ultima.id, detalle)
  }

  const enriquecidosPlaying = enrichPlaying(data.activeTournaments, now)
  const torneoInminente = proximoTorneo(enriquecidosPlaying)
  const enriquecidosOrganizing = enrichOrganizing(data.organizedTournaments, now)
  const finalizadosRecientes = buildFinalizados(data.playedTournaments, data.organizedTournaments, now)

  const comunidad: ComunidadMensaje = null

  const [tarjetas, eventosOrganizando] = await Promise.all([tarjetasPromesa, eventosPromesa])

  let activeRondaSummary: (PosicionEnLaRonda & { scoreParcial: number | null }) | null = null
  if (activeRonda) {
    const scores = await loadActiveRondaScores(supabase, activeRonda.id, userId)
    const posicion = posicionDeRondaEnCurso(activeRonda, scores)
    if (posicion) activeRondaSummary = { ...posicion, scoreParcial: null }
  }

  return (
    <CompetenciaTab
      userName={userName}
      indice={indiceVisible({ indice: data.indice })}
      activeRonda={activeRonda}
      tarjetas={tarjetas}
      activeRondaSummary={activeRondaSummary}
      torneoInminente={torneoInminente}
      playingInTournaments={enriquecidosPlaying}
      organizingTournaments={enriquecidosOrganizing}
      eventosOrganizando={eventosOrganizando}
      recentFinishedTournaments={finalizadosRecientes}
      finishedRondas={finishedRondas}
      mejoresDelMes={mejoresDelMes(data.rondasNormalizadas, fechaHoy)}
      comunidad={comunidad}
      fechaHoy={fechaHoy}
    />
  )
}
