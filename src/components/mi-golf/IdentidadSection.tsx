// Sección server (async) del tab Identidad. Hace su propio fetch vía la capa de
// datos y arma los props de IdentidadTab (client). Vive dentro de un <Suspense>
// en page.tsx, así que streamea independiente del tab Competencia.
import { createClient } from '@/utils/supabase/server'
import { IdentidadTab } from './IdentidadTab'
import { loadIdentidadData } from '@/lib/data/dashboard'
import { nivelDelIndice } from '@/golf/stats/categoria'
import { calcularStatsForma } from '@/lib/mi-golf/stats'
import { calcularTendencia } from '@/golf/stats/tendencia-diferencial'
import { getTaigerLine } from '@/lib/mi-golf/taiger-line'
import { indiceVisible } from '@/golf/core/indice-visible'

export async function IdentidadSection({ userId, userName }: { userId: string; userName: string }) {
  const supabase = await createClient()
  const data = await loadIdentidadData(supabase, userId)

  // El índice que se ve fuera de /perfil es el oficial (profiles.indice); la categoría sale del mismo número.
  const indice = indiceVisible({ indice: data.indice })
  const nivel = nivelDelIndice(indice)
  const stats = calcularStatsForma(data.historico, data.rondasNormalizadas ?? [])
  const tendencia = calcularTendencia(data.historico)
  const taigerLine = getTaigerLine({
    tendencia,
    golpesHastaSiguienteNivel: nivel?.golpes_hasta_siguiente ?? null,
    nombreSiguienteNivel: nivel?.nombre_siguiente ?? null,
    taigerSessionCount: data.taigerSessionCount,
    totalRounds: data.totalRounds,
  })

  return (
    <IdentidadTab
      userName={userName}
      indice={indice}
      nivel={nivel}
      totalRounds={data.totalRounds}
      taigerSessionCount={data.taigerSessionCount}
      stats={stats}
      taigerLine={taigerLine}
    />
  )
}
